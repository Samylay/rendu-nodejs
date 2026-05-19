/**
 * MCP inbound adapter — stdio transport (compatible Claude Desktop, Cursor, Cline…)
 *
 * Uses its own composition: InMemoryChunkRepository + IndexDocsUseCase so
 * the MCP process stays standalone (no shared SQLite with the Fastify server).
 * This is hexagonal architecture in action: same use cases, different adapters.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { readdir, readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { z } from 'zod'

import { OllamaEmbeddingAdapter } from '../../outbound/ollama/OllamaEmbeddingAdapter.js'
import { MarkdownDocumentLoader } from '../../outbound/filesystem/MarkdownDocumentLoader.js'
import { InMemoryChunkRepository } from '../../outbound/memory/InMemoryChunkRepository.js'
import { BuiltinToolExecutor } from '../../outbound/tools/BuiltinToolExecutor.js'
import { IndexDocsUseCase } from '../../../application/use-cases/IndexDocsUseCase.js'
import { RagUseCase } from '../../../application/use-cases/RagUseCase.js'

const searchDocsSchema = z.object({
  query: z.string().min(1),
  k: z.number().int().positive().optional()
})

const OLLAMA_URL = process.env.OLLAMA_URL ?? 'http://localhost:11434'
const EMBED_MODEL = process.env.EMBED_MODEL ?? 'nomic-embed-text'
const DOCS_DIR = join(process.cwd(), 'docs')

// ── Composition (MCP-specific) ────────────────────────────────────────────────
const embedding = new OllamaEmbeddingAdapter(OLLAMA_URL, EMBED_MODEL)
const chunkRepo = new InMemoryChunkRepository()
const loader = new MarkdownDocumentLoader(DOCS_DIR)
const indexDocs = new IndexDocsUseCase(loader, embedding, chunkRepo)
const rag = new RagUseCase(chunkRepo, embedding) // no LLM — search only
const tools = new BuiltinToolExecutor()

// ── MCP tool list: built-in tools + search_docs ───────────────────────────────
const MCP_TOOLS = [
  ...tools.getDefinitions().map(t => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema
  })),
  {
    name: 'search_docs',
    description: 'Recherche les passages les plus pertinents dans la documentation Markdown.',
    inputSchema: {
      type: 'object' as const,
      required: ['query'],
      properties: {
        query: { type: 'string', description: 'Question ou sujet à rechercher' },
        k: { type: 'number', description: 'Nombre de résultats (défaut: 3)', default: 3 }
      }
    }
  }
]

// ── MCP Server ────────────────────────────────────────────────────────────────
const server = new Server(
  { name: 'mongpt', version: '1.0.0' },
  { capabilities: { tools: {}, resources: {} } }
)

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: MCP_TOOLS }))

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params

  process.stderr.write(`[MCP] tool_call: ${name} ${JSON.stringify(args)}\n`)

  try {
    let result: string

    if (name === 'search_docs') {
      const parsed = searchDocsSchema.parse(args)
      const results = await rag.search(parsed.query, parsed.k ?? 3)
      result = results.length === 0
        ? 'Aucun document pertinent trouvé.'
        : results.map(r => `[${r.source}§${r.section}] (similarité: ${r.similarity})\n${r.content}`).join('\n\n---\n\n')
    } else {
      result = await tools.execute(name, args as Record<string, unknown>)
    }

    process.stderr.write(`[MCP] tool_result: ${result.slice(0, 100)}\n`)
    return { content: [{ type: 'text' as const, text: result }], isError: false }
  } catch (err) {
    process.stderr.write(`[MCP] tool_error: ${(err as Error).message}\n`)
    return { content: [{ type: 'text' as const, text: `Erreur: ${(err as Error).message}` }], isError: true }
  }
})

server.setRequestHandler(ListResourcesRequestSchema, async () => {
  const files = await readdir(DOCS_DIR, { recursive: true })
  const resources = (files as string[])
    .filter(f => extname(f) === '.md')
    .map(f => ({
      uri: `docs://${f}`,
      name: f,
      description: `Document Markdown: ${f}`,
      mimeType: 'text/markdown'
    }))
  return { resources }
})

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const filename = request.params.uri.replace('docs://', '')
  const content = await readFile(join(DOCS_DIR, filename), 'utf8')
  return {
    contents: [{ uri: request.params.uri, mimeType: 'text/markdown', text: content }]
  }
})

// ── Boot ─────────────────────────────────────────────────────────────────────
process.stderr.write('[MCP] Chargement des documents...\n')
try {
  const { files, chunks } = await indexDocs.execute()
  process.stderr.write(`[MCP] RAG: indexed ${chunks} chunks from ${files} files\n`)
} catch (err) {
  process.stderr.write(`[MCP] Avertissement: indexation échouée — ${(err as Error).message}\n`)
}
process.stderr.write('[MCP] Serveur mongpt démarré — en attente sur stdin\n')

const transport = new StdioServerTransport()
await server.connect(transport)
