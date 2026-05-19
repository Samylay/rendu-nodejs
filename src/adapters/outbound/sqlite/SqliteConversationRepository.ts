import type Database from 'better-sqlite3'
import type { ConversationRepositoryPort } from '../../../application/ports/outbound/ConversationRepositoryPort.js'
import type { Statements } from './schema.js'
import type { Conversation, ConversationWithCount, Message, MessageRole } from '../../../domain/Conversation.js'

export class SqliteConversationRepository implements ConversationRepositoryPort {
  constructor(
    private readonly db: Database.Database,
    private readonly stmts: Statements
  ) {}

  create(title: string): Conversation {
    return this.stmts.createConv.get(title) as Conversation
  }

  list(): ConversationWithCount[] {
    return this.stmts.listConvs.all() as ConversationWithCount[]
  }

  findById(id: number): Conversation | null {
    return (this.stmts.getConv.get(id) as Conversation | undefined) ?? null
  }

  delete(id: number): boolean {
    return this.stmts.deleteConv.run(id).changes > 0
  }

  updateTitle(id: number, title: string): void {
    this.stmts.updateTitle.run(title, id)
  }

  getMessages(conversationId: number): Message[] {
    return this.stmts.getMessages.all(conversationId) as Message[]
  }

  addMessage(conversationId: number, role: MessageRole, content: string): Message {
    return this.stmts.addMessage.get(conversationId, role, content) as Message
  }
}
