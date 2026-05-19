import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Container } from '../../../composition/container.js'

interface Options extends FastifyPluginOptions { container: Container }

const bodySchema = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string', minLength: 1, maxLength: 4096 } },
  additionalProperties: false
}

export async function agentRoute(app: FastifyInstance, opts: Options): Promise<void> {
  const { agentLoop } = opts.container

  app.post<{ Body: { message: string } }>('/chat/agent', {
    schema: { body: bodySchema }
  }, async (request, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    })

    const send = (p: unknown) => reply.raw.write(`data: ${JSON.stringify(p)}\n\n`)
    const controller = new AbortController()
    request.raw.once('close', () => controller.abort())

    try {
      for await (const event of agentLoop.execute(request.body.message, controller.signal)) {
        send(event)
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        request.log.error(err, 'Agent error')
        send({ type: 'error', message: (err as Error).message })
      }
    } finally {
      reply.raw.end()
    }
  })
}
