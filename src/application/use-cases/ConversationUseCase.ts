import type { ConversationRepositoryPort } from '../ports/outbound/ConversationRepositoryPort.js'
import type { LlmPort } from '../ports/outbound/LlmPort.js'
import type { Conversation, ConversationWithCount, Message } from '../../domain/Conversation.js'
import { NotFoundError } from '../../domain/errors.js'

export class ConversationUseCase {
  constructor(
    private readonly repo: ConversationRepositoryPort,
    private readonly llm: LlmPort
  ) {}

  create(): Conversation {
    return this.repo.create('Nouvelle conversation')
  }

  list(): ConversationWithCount[] {
    return this.repo.list()
  }

  get(id: number): (Conversation & { messages: Message[] }) | null {
    const conv = this.repo.findById(id)
    if (!conv) return null
    return { ...conv, messages: this.repo.getMessages(id) }
  }

  delete(id: number): boolean {
    return this.repo.delete(id)
  }

  async *streamChat(conversationId: number, message: string, signal?: AbortSignal): AsyncGenerator<string> {
    if (!this.repo.findById(conversationId)) {
      throw new NotFoundError(`Conversation ${conversationId} introuvable`)
    }

    const history = this.repo.getMessages(conversationId)
    if (history.length === 0) {
      this.repo.updateTitle(conversationId, message.slice(0, 60))
    }

    this.repo.addMessage(conversationId, 'user', message)

    const llmMessages = this.repo.getMessages(conversationId)
      .map(m => ({ role: m.role, content: m.content }))

    let fullResponse = ''
    for await (const token of this.llm.streamChat(llmMessages, signal)) {
      fullResponse += token
      yield token
    }

    // Only persisted if stream completed (not aborted)
    if (fullResponse) {
      this.repo.addMessage(conversationId, 'assistant', fullResponse)
    }
  }
}
