export type MessageRole = 'user' | 'assistant' | 'system' | 'tool'

export interface Conversation {
  id: number
  title: string
  createdAt: string
}

export interface ConversationWithCount extends Conversation {
  messageCount: number
}

export interface Message {
  id: number
  conversationId: number
  role: MessageRole
  content: string
  createdAt: string
}
