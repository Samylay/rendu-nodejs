export interface ToolParameterSchema {
  type: string
  description?: string
  default?: unknown
}

export interface ToolInputSchema {
  type: 'object'
  required?: string[]
  properties: Record<string, ToolParameterSchema>
}

export interface ToolDefinition {
  name: string
  description: string
  inputSchema: ToolInputSchema
}

export interface ToolCall {
  function: {
    name: string
    arguments: Record<string, unknown>
  }
}

export type AgentEvent =
  | { type: 'token'; value: string }
  | { type: 'tool_call'; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; name: string; result: string }
  | { type: 'done' }
