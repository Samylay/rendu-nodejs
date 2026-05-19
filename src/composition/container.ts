import Database from 'better-sqlite3'
import { join } from 'node:path'
import { initSchema, prepareStatements } from '../adapters/outbound/sqlite/schema.js'
import { SqliteConversationRepository } from '../adapters/outbound/sqlite/SqliteConversationRepository.js'
import { SqliteChunkRepository } from '../adapters/outbound/sqlite/SqliteChunkRepository.js'
import { OllamaLlmAdapter } from '../adapters/outbound/ollama/OllamaLlmAdapter.js'
import { OllamaEmbeddingAdapter } from '../adapters/outbound/ollama/OllamaEmbeddingAdapter.js'
import { MarkdownDocumentLoader } from '../adapters/outbound/filesystem/MarkdownDocumentLoader.js'
import { BuiltinToolExecutor } from '../adapters/outbound/tools/BuiltinToolExecutor.js'
import { ChatUseCase } from '../application/use-cases/ChatUseCase.js'
import { AgentLoopUseCase } from '../application/use-cases/AgentLoopUseCase.js'
import { ConversationUseCase } from '../application/use-cases/ConversationUseCase.js'
import { RagUseCase } from '../application/use-cases/RagUseCase.js'
import { IndexDocsUseCase } from '../application/use-cases/IndexDocsUseCase.js'

export interface Container {
  dispose(): void
  chat: ChatUseCase
  agentLoop: AgentLoopUseCase
  conversation: ConversationUseCase
  rag: RagUseCase
  indexDocs: IndexDocsUseCase
}

export function buildContainer(): Container {
  const dbPath = process.env.DB_PATH ?? join(process.cwd(), 'data.db')
  const ollamaUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434'
  const ollamaModel = process.env.OLLAMA_MODEL ?? 'llama3.2'
  const embedModel = process.env.EMBED_MODEL ?? 'nomic-embed-text'
  const docsDir = join(process.cwd(), 'docs')

  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  initSchema(db)
  const stmts = prepareStatements(db)

  // ── Outbound adapters ──────────────────────────────────────────────────────
  const llm = new OllamaLlmAdapter(ollamaUrl, ollamaModel)
  const embedding = new OllamaEmbeddingAdapter(ollamaUrl, embedModel)
  const convRepo = new SqliteConversationRepository(db, stmts)
  const chunkRepo = new SqliteChunkRepository(stmts)
  const loader = new MarkdownDocumentLoader(docsDir)
  const tools = new BuiltinToolExecutor()

  // ── Use cases ──────────────────────────────────────────────────────────────
  return {
    dispose: () => db.close(),
    chat: new ChatUseCase(llm),
    agentLoop: new AgentLoopUseCase(llm, tools),
    conversation: new ConversationUseCase(convRepo, llm),
    rag: new RagUseCase(chunkRepo, embedding, llm),
    indexDocs: new IndexDocsUseCase(loader, embedding, chunkRepo),
  }
}
