import type { Chunk } from '../../../domain/Chunk.js'

export interface StoredChunk extends Chunk {
  id: number
  embedding: number[]
}

export interface ChunkRepositoryPort {
  insert(chunk: Chunk, embedding: number[]): void
  getAll(): StoredChunk[]
  count(): number
  clear(): void
}
