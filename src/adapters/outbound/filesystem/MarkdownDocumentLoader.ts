import { readdir, readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import type { DocumentLoaderPort, DocumentFile } from '../../../application/ports/outbound/DocumentLoaderPort.js'

export class MarkdownDocumentLoader implements DocumentLoaderPort {
  constructor(private readonly docsDir: string) {}

  async loadAll(): Promise<DocumentFile[]> {
    const entries = await readdir(this.docsDir, { recursive: true })
    const mdFiles = entries.filter((f): f is string => typeof f === 'string' && extname(f) === '.md')

    return Promise.all(
      mdFiles.map(async filename => ({
        filename,
        content: await readFile(join(this.docsDir, filename), 'utf8')
      }))
    )
  }
}
