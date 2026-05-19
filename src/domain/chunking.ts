import matter from 'gray-matter'
import type { Chunk } from './Chunk.js'

const CHUNK_SIZE = 500  // approximate tokens (1 token ≈ 4 chars)
const OVERLAP = 50      // overlap tokens between adjacent chunks

export function chunkMarkdown(content: string, source: string): Chunk[] {
  const { data: frontmatter, content: body } = matter(content)
  const title = (frontmatter.title as string | undefined) ?? source

  const paragraphs = body.split(/\n\n+/).map(p => p.trim()).filter(Boolean)

  const chunks: Chunk[] = []
  let currentChunk = ''
  let currentSection = title
  let position = 0

  const flush = () => {
    if (currentChunk.trim()) {
      chunks.push({ source, section: currentSection, position: position++, content: currentChunk.trim() })
    }
  }

  for (const paragraph of paragraphs) {
    const headingMatch = paragraph.match(/^#{1,3}\s+(.+)/)
    if (headingMatch) currentSection = headingMatch[1]

    const approxTokens = (currentChunk + paragraph).length / 4

    if (approxTokens > CHUNK_SIZE && currentChunk) {
      flush()
      const overlapChars = OVERLAP * 4
      currentChunk = currentChunk.slice(-overlapChars) + '\n\n' + paragraph
    } else {
      currentChunk = currentChunk ? currentChunk + '\n\n' + paragraph : paragraph
    }
  }

  flush()
  return chunks
}
