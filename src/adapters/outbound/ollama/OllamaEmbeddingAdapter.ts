import type { EmbeddingPort } from '../../../application/ports/outbound/EmbeddingPort.js'

export class OllamaEmbeddingAdapter implements EmbeddingPort {
  constructor(
    private readonly baseUrl: string,
    private readonly model: string
  ) {}

  async embed(text: string): Promise<number[]> {
    const res = await fetch(`${this.baseUrl}/api/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.model, prompt: text })
    })
    if (!res.ok) throw new Error(`Ollama embeddings error: ${res.status}`)
    const data = await res.json() as { embedding: number[] }
    return data.embedding
  }
}
