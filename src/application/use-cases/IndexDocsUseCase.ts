import type { DocumentLoaderPort } from '../ports/outbound/DocumentLoaderPort.js'
import type { EmbeddingPort } from '../ports/outbound/EmbeddingPort.js'
import type { ChunkRepositoryPort } from '../ports/outbound/ChunkRepositoryPort.js'
import { chunkMarkdown } from '../../domain/chunking.js'

export class IndexDocsUseCase {
  constructor(
    private readonly loader: DocumentLoaderPort,
    private readonly embedding: EmbeddingPort,
    private readonly chunks: ChunkRepositoryPort
  ) {}

  isIndexed(): boolean {
    return this.chunks.count() > 0
  }

  async execute(): Promise<{ files: number; chunks: number }> {
    this.chunks.clear()
    const docs = await this.loader.loadAll()
    let totalChunks = 0

    for (const doc of docs) {
      const chunks = chunkMarkdown(doc.content, doc.filename)
      for (const chunk of chunks) {
        const embedding = await this.embedding.embed(chunk.content)
        this.chunks.insert(chunk, embedding)
        totalChunks++
      }
    }

    return { files: docs.length, chunks: totalChunks }
  }
}
