import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { toolDefinitions, executeTool } from '../tools/registry.js'
import type { OllamaMessage, ToolCall, SseEvent } from '../types/index.js'

const OLLAMA_URL = process.env['OLLAMA_URL'] ?? 'http://localhost:11434'
const MODEL = process.env['OLLAMA_MODEL'] ?? 'llama3.2'
const MAX_ITERATIONS = 5

interface AgentBody { message: string }

const agentBodySchema = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string', minLength: 1, maxLength: 4096 } },
  additionalProperties: false
} as const

function makeAbortOnDisconnect(request: FastifyRequest): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController()
  const onClose = (): void => { controller.abort() }
  request.socket.once('close', onClose)
  const cleanup = (): void => { request.socket.removeListener('close', onClose) }
  return { controller, cleanup }
}

export const agentRoute: FastifyPluginAsync = async (app) => {
  app.post<{ Body: AgentBody }>('/chat/agent', {
    schema: { body: agentBodySchema }
  }, async (request, reply) => {
    const { message } = request.body
    const messages: OllamaMessage[] = [{ role: 'user', content: message }]

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    })

    const sendEvent = (payload: SseEvent): void => {
      reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`)
    }

    const { controller, cleanup } = makeAbortOnDisconnect(request)

    try {
      for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
        const res = await fetch(`${OLLAMA_URL}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ model: MODEL, messages, tools: toolDefinitions, stream: true })
        })

        if (!res.ok) {
          const text = await res.text()
          request.log.error({ status: res.status, body: text }, 'Ollama error')
          sendEvent({ type: 'error', message: 'Ollama request failed' })
          break
        }

        if (res.body === null) {
          sendEvent({ type: 'error', message: 'No response body' })
          break
        }

        let assistantContent = ''
        const toolCalls: ToolCall[] = []

        for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
          const lines = Buffer.from(chunk).toString('utf8').split('\n').filter(Boolean)
          for (const line of lines) {
            const parsed = JSON.parse(line) as {
              message?: { content?: string; tool_calls?: ToolCall[] }
            }
            if (parsed.message?.content) {
              assistantContent += parsed.message.content
              sendEvent({ type: 'token', value: parsed.message.content })
            }
            if (parsed.message?.tool_calls?.length) {
              toolCalls.push(...parsed.message.tool_calls)
            }
          }
        }

        const assistantMsg: OllamaMessage = { role: 'assistant', content: assistantContent }
        if (toolCalls.length > 0) assistantMsg.tool_calls = toolCalls
        messages.push(assistantMsg)

        if (toolCalls.length === 0) {
          sendEvent({ type: 'done' })
          break
        }

        for (const tc of toolCalls) {
          const name = tc.function.name
          const args = tc.function.arguments

          request.log.info({ name, args }, 'Tool call')
          sendEvent({ type: 'tool_call', name, args })

          let result: string
          try {
            result = await executeTool(name, args)
          } catch (err) {
            result = `Erreur: ${(err as Error).message}`
            request.log.warn({ name, err: (err as Error).message }, 'Tool error')
          }

          request.log.info({ name, result }, 'Tool result')
          sendEvent({ type: 'tool_result', name, result })
          messages.push({ role: 'tool', content: result })
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        request.log.error(err, 'Agent error')
        sendEvent({ type: 'error', message: (err as Error).message })
      }
    } finally {
      cleanup()
      reply.raw.end()
    }
  })
}
