import type { ToolCall } from './Tool.js'

export interface LlmMessage {
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  tool_calls?: ToolCall[]
}
