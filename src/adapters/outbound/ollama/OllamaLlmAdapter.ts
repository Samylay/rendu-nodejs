import type { LlmPort, LlmStreamEvent } from '../../../application/ports/outbound/LlmPort.js'
import type { LlmMessage } from '../../../domain/LlmMessage.js'
import type { ToolDefinition } from '../../../domain/Tool.js'

interface OllamaChunk {
  message?: {
    content?: string
    tool_calls?: Array<{ function: { name: string; arguments: Record<string, unknown> } }>
  }
  done?: boolean
}

export class OllamaLlmAdapter implements LlmPort {
  constructor(
    private readonly baseUrl: string,
    private readonly model: string
  ) {}

  async chat(messages: LlmMessage[]): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, messages, stream: false })
    })
    if (!res.ok) throw new Error(`Ollama error: ${res.status}`)
    const data = await res.json() as { message: { content: string } }
    return data.message.content
  }

  async *streamChat(messages: LlmMessage[], signal?: AbortSignal): AsyncGenerator<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ model: this.model, messages, stream: true })
    })
    if (!res.ok) throw new Error(`Ollama error: ${res.status}`)

    for await (const parsed of parseNdjsonStream(res.body!)) {
      if (parsed.message?.content) yield parsed.message.content
    }
  }

  async *streamAgentStep(
    messages: LlmMessage[],
    toolDefs: ToolDefinition[],
    signal?: AbortSignal
  ): AsyncGenerator<LlmStreamEvent> {
    const ollamaTools = toolDefs.map(t => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.inputSchema }
    }))

    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ model: this.model, messages, tools: ollamaTools, stream: true })
    })
    if (!res.ok) throw new Error(`Ollama error: ${res.status}`)

    let content = ''
    const toolCalls: Array<{ name: string; args: Record<string, unknown> }> = []

    for await (const parsed of parseNdjsonStream(res.body!)) {
      if (parsed.message?.content) {
        content += parsed.message.content
        yield { type: 'token', value: parsed.message.content }
      }
      if (parsed.message?.tool_calls?.length) {
        for (const tc of parsed.message.tool_calls) {
          toolCalls.push({ name: tc.function.name, args: tc.function.arguments })
        }
      }
    }

    yield { type: 'step_done', result: { content, toolCalls } }
  }
}

// Buffers incomplete lines across TCP chunks so JSON.parse never sees a fragment.
async function* parseNdjsonStream(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChunk> {
  let remainder = ''
  for await (const chunk of body) {
    const text = remainder + Buffer.from(chunk as Uint8Array).toString('utf8')
    const lines = text.split('\n')
    remainder = lines.pop() ?? ''
    for (const line of lines) {
      if (line.trim()) yield JSON.parse(line) as OllamaChunk
    }
  }
  if (remainder.trim()) yield JSON.parse(remainder) as OllamaChunk
}
