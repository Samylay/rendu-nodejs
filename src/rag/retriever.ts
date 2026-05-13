import { getEmbedding } from './indexer.js'
import type { Statement } from 'better-sqlite3'
import type { Chunk, RankedChunk } from '../types/index.js'

const MIN_SIMILARITY = 0.65

interface RetrieverStmts {
  getAllChunks: Statement<[], Chunk>
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    const ai = a[i] ?? 0
    const bi = b[i] ?? 0
    dot += ai * bi
    normA += ai * ai
    normB += bi * bi
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

export async function retrieve(
  stmts: RetrieverStmts,
  query: string,
  k = 4
): Promise<RankedChunk[]> {
  const queryEmbedding = await getEmbedding(query)
  const chunks = stmts.getAllChunks.all()

  return chunks
    .map(chunk => {
      const embedding = JSON.parse(chunk.embedding) as number[]
      const similarity = cosineSimilarity(queryEmbedding, embedding)
      const { embedding: _embedding, ...rest } = chunk
      return { ...rest, similarity }
    })
    .filter(c => c.similarity >= MIN_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k)
}
