import type { LlmPort } from '../ports/outbound/LlmPort.js'
import type { ToolExecutorPort } from '../ports/outbound/ToolExecutorPort.js'
import type { LlmMessage } from '../../domain/LlmMessage.js'
import type { AgentEvent } from '../../domain/Tool.js'

const MAX_ITERATIONS = 5

export class AgentLoopUseCase {
  constructor(
    private readonly llm: LlmPort,
    private readonly tools: ToolExecutorPort
  ) {}

  async *execute(message: string, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
    const messages: LlmMessage[] = [{ role: 'user', content: message }]
    const toolDefs = this.tools.getDefinitions()

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      let stepContent = ''
      let stepToolCalls: Array<{ name: string; args: Record<string, unknown> }> = []

      for await (const event of this.llm.streamAgentStep(messages, toolDefs, signal)) {
        if (event.type === 'token') {
          yield { type: 'token', value: event.value }
        } else {
          stepContent = event.result.content
          stepToolCalls = event.result.toolCalls
        }
      }

      messages.push({
        role: 'assistant',
        content: stepContent,
        ...(stepToolCalls.length ? {
          tool_calls: stepToolCalls.map(tc => ({ function: { name: tc.name, arguments: tc.args } }))
        } : {})
      })

      if (!stepToolCalls.length) {
        yield { type: 'done' }
        return
      }

      for (const tc of stepToolCalls) {
        yield { type: 'tool_call', name: tc.name, args: tc.args }

        let result: string
        try {
          result = await this.tools.execute(tc.name, tc.args)
        } catch (err) {
          result = `Erreur: ${(err as Error).message}`
        }

        yield { type: 'tool_result', name: tc.name, result }
        messages.push({ role: 'tool', content: result })
      }
    }
  }
}
