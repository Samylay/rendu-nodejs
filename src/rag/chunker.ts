import matter from 'gray-matter'

const CHUNK_SIZE = 500
const OVERLAP = 50

export interface ChunkResult {
  source: string
  section: string
  position: number
  content: string
}

export function chunkMarkdown(content: string, source: string): ChunkResult[] {
  const { data: frontmatter, content: body } = matter(content)
  const title = (frontmatter['title'] as string | undefined) ?? source

  const paragraphs = body.split(/\n\n+/).map((p: string) => p.trim()).filter(Boolean)

  const chunks: ChunkResult[] = []
  let currentChunk = ''
  let currentSection = title
  let position = 0

  const flush = (): void => {
    if (currentChunk.trim()) {
      chunks.push({
        source,
        section: currentSection,
        position: position++,
        content: currentChunk.trim()
      })
    }
  }

  for (const paragraph of paragraphs) {
    const headingMatch = paragraph.match(/^#{1,3}\s+(.+)/)
    if (headingMatch !== null) {
      currentSection = headingMatch[1] ?? currentSection
    }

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
