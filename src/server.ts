import { buildContainer } from './composition/container.js'
import { buildApp } from './app.js'

const container = buildContainer()
const app = await buildApp(container)

if (!container.indexDocs.isIndexed()) {
  app.log.info('RAG: aucun chunk en base, indexation des documents...')
  try {
    const { files, chunks } = await container.indexDocs.execute()
    app.log.info(`RAG: indexed ${chunks} chunks from ${files} files`)
  } catch (err) {
    app.log.warn({ err: (err as Error).message }, 'RAG: indexation échouée (docs vides ou Ollama indisponible)')
  }
} else {
  app.log.info('RAG: chunks déjà indexés')
}

try {
  await app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' })
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
