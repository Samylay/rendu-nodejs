import type { ChunkRepositoryPort, StoredChunk } from '../../../application/ports/outbound/ChunkRepositoryPort.js'
import type { Chunk } from '../../../domain/Chunk.js'

export class InMemoryChunkRepository implements ChunkRepositoryPort {
  private store: StoredChunk[] = []
  private nextId = 1

  insert(chunk: Chunk, embedding: number[]): void {
    this.store.push({ ...chunk, id: this.nextId++, embedding })
  }

  getAll(): StoredChunk[] {
    return this.store
  }

  count(): number {
    return this.store.length
  }

  clear(): void {
    this.store = []
    this.nextId = 1
  }
}
