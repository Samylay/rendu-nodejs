import type { LlmPort } from '../ports/outbound/LlmPort.js'
import type { LlmMessage } from '../../domain/LlmMessage.js'

export class ChatUseCase {
  constructor(private readonly llm: LlmPort) {}

  async chat(message: string): Promise<string> {
    const messages: LlmMessage[] = [{ role: 'user', content: message }]
    return this.llm.chat(messages)
  }

  streamChat(message: string, signal?: AbortSignal): AsyncGenerator<string> {
    const messages: LlmMessage[] = [{ role: 'user', content: message }]
    return this.llm.streamChat(messages, signal)
  }
}
