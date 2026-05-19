import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Container } from '../../../composition/container.js'

interface Options extends FastifyPluginOptions { container: Container }

const bodySchema = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string', minLength: 1, maxLength: 4096 } },
  additionalProperties: false
}

function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  }
}

export async function chatRoute(app: FastifyInstance, opts: Options): Promise<void> {
  const { chat } = opts.container

  app.post<{ Body: { message: string } }>('/chat', {
    schema: {
      body: bodySchema,
      response: { 200: { type: 'object', properties: { response: { type: 'string' } } } }
    }
  }, async (request, reply) => {
    try {
      const response = await chat.chat(request.body.message)
      return { response }
    } catch (err) {
      request.log.error(err, 'Chat error')
      return reply.status(502).send({ error: 'LLM request failed' })
    }
  })

  app.post<{ Body: { message: string } }>('/chat/stream', {
    schema: { body: bodySchema }
  }, async (request, reply) => {
    const controller = new AbortController()
    request.raw.once('close', () => controller.abort())

    reply.raw.writeHead(200, sseHeaders())
    const send = (p: unknown) => reply.raw.write(`data: ${JSON.stringify(p)}\n\n`)

    try {
      for await (const token of chat.streamChat(request.body.message, controller.signal)) {
        send({ type: 'token', value: token })
      }
      send({ type: 'done' })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        request.log.error(err, 'Streaming error')
        send({ type: 'error', message: (err as Error).message })
      }
    } finally {
      reply.raw.end()
    }
  })
}
