import type { ToolDefinition } from '../../../domain/Tool.js'

export interface ToolExecutorPort {
  execute(name: string, args: Record<string, unknown>): Promise<string>
  getDefinitions(): ToolDefinition[]
}
