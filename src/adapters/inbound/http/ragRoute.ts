import type { FastifyInstance, FastifyPluginOptions } from 'fastify'
import type { Container } from '../../../composition/container.js'

interface Options extends FastifyPluginOptions { container: Container }

export async function ragRoute(app: FastifyInstance, opts: Options): Promise<void> {
  const { rag, indexDocs } = opts.container

  app.post('/rag/reindex', async (request) => {
    request.log.info('RAG: réindexation manuelle déclenchée')
    const result = await indexDocs.execute()
    return { indexed: true, ...result }
  })

  app.post<{ Body: { query: string; k?: number } }>('/rag/search', {
    schema: {
      body: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', minLength: 1 },
          k: { type: 'integer', minimum: 1, maximum: 10, default: 4 }
        },
        additionalProperties: false
      }
    }
  }, async (request) => {
    const { query, k = 4 } = request.body
    const results = await rag.search(query, k)
    return results.map(r => ({
      source: r.source,
      section: r.section,
      content: r.content,
      similarity: Math.round(r.similarity * 1000) / 1000
    }))
  })

  app.post<{ Body: { message: string } }>('/chat/rag', {
    schema: {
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
      for await (const event of rag.ragChat(request.body.message, controller.signal)) {
        if (event.type === 'no_results') {
          send({ type: 'token', value: "Je ne trouve pas l'information dans mes documents." })
          send({ type: 'done' })
        } else {
          send(event)
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        request.log.error(err, 'RAG streaming error')
        send({ type: 'error', message: (err as Error).message })
      }
    } finally {
      reply.raw.end()
    }
  })
}
