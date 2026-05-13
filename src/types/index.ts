export interface Conversation {
  id: number
  title: string
  createdAt: string
  messageCount: number
}

export interface Message {
  id: number
  conversationId: number
  role: 'user' | 'assistant' | 'system'
  content: string
  createdAt: string
}

export interface Chunk {
  id: number
  source: string
  section: string
  position: number
  content: string
  embedding: string
}

export interface RankedChunk {
  id: number
  source: string
  section: string
  position: number
  content: string
  similarity: number
}

export interface SourceRef {
  source: string
  section: string
  similarity: number
}

export interface OllamaMessage {
  role: string
  content: string
  tool_calls?: ToolCall[]
}

export interface ToolCall {
  function: {
    name: string
    arguments: unknown
  }
}

export type SseEvent =
  | { type: 'token'; value: string }
  | { type: 'done' }
  | { type: 'error'; message: string }
  | { type: 'tool_call'; name: string; args: unknown }
  | { type: 'tool_result'; name: string; result: string }
  | { type: 'sources'; sources: SourceRef[] }
