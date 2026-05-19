import type { Conversation, ConversationWithCount, Message, MessageRole } from '../../../domain/Conversation.js'

export interface ConversationRepositoryPort {
  create(title: string): Conversation
  list(): ConversationWithCount[]
  findById(id: number): Conversation | null
  delete(id: number): boolean
  updateTitle(id: number, title: string): void
  getMessages(conversationId: number): Message[]
  addMessage(conversationId: number, role: MessageRole, content: string): Message
}
