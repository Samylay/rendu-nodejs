import Fastify from 'fastify'
import sensible from '@fastify/sensible'
import type { Container } from './composition/container.js'
import { healthRoute } from './adapters/inbound/http/healthRoute.js'
import { chatRoute } from './adapters/inbound/http/chatRoute.js'
import { conversationsRoute } from './adapters/inbound/http/conversationsRoute.js'
import { agentRoute } from './adapters/inbound/http/agentRoute.js'
import { ragRoute } from './adapters/inbound/http/ragRoute.js'

export async function buildApp(container: Container, opts: Record<string, unknown> = {}) {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      transport: process.env.NODE_ENV !== 'production'
        ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } }
        : undefined
    },
    ...opts
  })

  await app.register(sensible)

  await app.register(healthRoute)
  await app.register(chatRoute, { container })
  await app.register(conversationsRoute, { container })
  await app.register(agentRoute, { container })
  await app.register(ragRoute, { container })

  app.addHook('onClose', () => container.dispose())

  return app
}
