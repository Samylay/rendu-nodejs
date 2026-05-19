import type { ChunkRepositoryPort } from '../ports/outbound/ChunkRepositoryPort.js'
import type { EmbeddingPort } from '../ports/outbound/EmbeddingPort.js'
import type { LlmPort } from '../ports/outbound/LlmPort.js'
import type { RankedChunk } from '../../domain/Chunk.js'
import { cosineSimilarity } from '../../domain/similarity.js'

const MIN_SIMILARITY = 0.65

const RAG_SYSTEM_PROMPT = `Tu es un assistant qui répond UNIQUEMENT à partir du contexte ci-dessous.
Si le contexte ne contient pas la réponse, réponds exactement : "Je ne trouve pas l'information dans mes documents."
Cite tes sources entre crochets, format [fichier.md§section].`

export type RagChatEvent =
  | { type: 'sources'; sources: Array<{ source: string; section: string; similarity: number }> }
  | { type: 'token'; value: string }
  | { type: 'done' }
  | { type: 'no_results' }

export class RagUseCase {
  // llm is optional — search() works without it; ragChat() requires it
  constructor(
    private readonly chunks: ChunkRepositoryPort,
    private readonly embedding: EmbeddingPort,
    private readonly llm?: LlmPort
  ) {}

  async search(query: string, k = 4): Promise<RankedChunk[]> {
    const queryEmbedding = await this.embedding.embed(query)
    return this.chunks.getAll()
      .map(c => ({
        source: c.source,
        section: c.section,
        position: c.position,
        content: c.content,
        similarity: cosineSimilarity(queryEmbedding, c.embedding)
      }))
      .filter(c => c.similarity >= MIN_SIMILARITY)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, k)
  }

  async *ragChat(message: string, signal?: AbortSignal): AsyncGenerator<RagChatEvent> {
    if (!this.llm) throw new Error('LlmPort required for ragChat')

    const ranked = await this.search(message)

    if (ranked.length === 0) {
      yield { type: 'no_results' }
      return
    }

    yield {
      type: 'sources',
      sources: ranked.map(c => ({
        source: c.source,
        section: c.section,
        similarity: Math.round(c.similarity * 1000) / 1000
      }))
    }

    const contextBlock = ranked.map(c => `[${c.source}§${c.section}]\n${c.content}`).join('\n\n---\n\n')
    const systemMessage = `${RAG_SYSTEM_PROMPT}\n\nContexte :\n${contextBlock}`

    for await (const token of this.llm.streamChat(
      [{ role: 'system', content: systemMessage }, { role: 'user', content: message }],
      signal
    )) {
      yield { type: 'token', value: token }
    }

    yield { type: 'done' }
  }
}
