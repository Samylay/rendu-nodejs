export interface Chunk {
  source: string
  section: string
  position: number
  content: string
}

export interface RankedChunk extends Chunk {
  similarity: number
}
