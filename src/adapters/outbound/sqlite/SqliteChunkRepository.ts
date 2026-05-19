import type { ChunkRepositoryPort, StoredChunk } from '../../../application/ports/outbound/ChunkRepositoryPort.js'
import type { Chunk } from '../../../domain/Chunk.js'
import type { Statements } from './schema.js'

interface RawChunkRow {
  id: number
  source: string
  section: string
  position: number
  content: string
  embedding: string
}

export class SqliteChunkRepository implements ChunkRepositoryPort {
  constructor(private readonly stmts: Statements) {}

  insert(chunk: Chunk, embedding: number[]): void {
    this.stmts.insertChunk.run(
      chunk.source,
      chunk.section,
      chunk.position,
      chunk.content,
      JSON.stringify(embedding)
    )
  }

  getAll(): StoredChunk[] {
    return (this.stmts.getAllChunks.all() as RawChunkRow[]).map(row => ({
      id: row.id,
      source: row.source,
      section: row.section,
      position: row.position,
      content: row.content,
      embedding: JSON.parse(row.embedding) as number[]
    }))
  }

  count(): number {
    return (this.stmts.countChunks.get() as { count: number }).count
  }

  clear(): void {
    this.stmts.clearChunks.run()
  }
}
