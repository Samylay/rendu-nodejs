import type { LlmMessage } from '../../../domain/LlmMessage.js'
import type { ToolDefinition } from '../../../domain/Tool.js'

export interface LlmStepResult {
  content: string
  toolCalls: Array<{ name: string; args: Record<string, unknown> }>
}

export type LlmStreamEvent =
  | { type: 'token'; value: string }
  | { type: 'step_done'; result: LlmStepResult }

export interface LlmPort {
  chat(messages: LlmMessage[]): Promise<string>
  streamChat(messages: LlmMessage[], signal?: AbortSignal): AsyncGenerator<string>
  streamAgentStep(
    messages: LlmMessage[],
    toolDefs: ToolDefinition[],
    signal?: AbortSignal
  ): AsyncGenerator<LlmStreamEvent>
}
