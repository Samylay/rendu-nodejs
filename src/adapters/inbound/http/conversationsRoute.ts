import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Container } from '../../../composition/container.js'
import { NotFoundError } from '../../../domain/errors.js'

interface Options extends FastifyPluginOptions { container: Container }

const messageSchema = {
  $id: 'Message',
  type: 'object',
  properties: {
    id: { type: 'integer' },
    conversationId: { type: 'integer' },
    role: { type: 'string' },
    content: { type: 'string' },
    createdAt: { type: 'string' }
  }
}

const conversationSchema = {
  $id: 'Conversation',
  type: 'object',
  properties: {
    id: { type: 'integer' },
    title: { type: 'string' },
    createdAt: { type: 'string' },
    messageCount: { type: 'integer' }
  }
}

export async function conversationsRoute(app: FastifyInstance, opts: Options): Promise<void> {
  const { conversation } = opts.container

  app.addSchema(messageSchema)
  app.addSchema(conversationSchema)

  app.post('/conversations', {
    schema: { response: { 201: { $ref: 'Conversation#' } } }
  }, async (_request, reply) => {
    return reply.status(201).send(conversation.create())
  })

  app.get('/conversations', {
    schema: { response: { 200: { type: 'array', items: { $ref: 'Conversation#' } } } }
  }, async () => conversation.list())

  app.get<{ Params: { id: string } }>('/conversations/:id', {
    schema: {
      params: { type: 'object', properties: { id: { type: 'integer' } } },
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            title: { type: 'string' },
            createdAt: { type: 'string' },
            messages: { type: 'array', items: { $ref: 'Message#' } }
          }
        }
      }
    }
  }, async (request, reply) => {
    const result = conversation.get(Number(request.params.id))
    if (!result) return reply.notFound(`Conversation ${request.params.id} introuvable`)
    return result
  })

  app.delete<{ Params: { id: string } }>('/conversations/:id', {
    schema: { params: { type: 'object', properties: { id: { type: 'integer' } } } }
  }, async (request, reply) => {
    const deleted = conversation.delete(Number(request.params.id))
    if (!deleted) return reply.notFound(`Conversation ${request.params.id} introuvable`)
    return reply.status(204).send()
  })

  app.post<{ Params: { id: string }; Body: { message: string } }>('/conversations/:id/messages', {
    schema: {
      params: { type: 'object', properties: { id: { type: 'integer' } } },
      body: {
        type: 'object',
        required: ['message'],
        properties: { message: { type: 'string', minLength: 1, maxLength: 4096 } },
        additionalProperties: false
      }
    }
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
      for await (const token of conversation.streamChat(
        Number(request.params.id),
        request.body.message,
        controller.signal
      )) {
        send({ type: 'token', value: token })
      }
      send({ type: 'done' })
    } catch (err) {
      if (err instanceof NotFoundError) {
        // Headers already sent — close stream with error event
        send({ type: 'error', message: err.message })
      } else if ((err as Error).name !== 'AbortError') {
        request.log.error(err, 'Conversation streaming error')
        send({ type: 'error', message: (err as Error).message })
      }
    } finally {
      reply.raw.end()
    }
  })
}
