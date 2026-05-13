import fp from 'fastify-plugin'
import type { FastifyPluginAsync } from 'fastify'
import Database, { type Statement } from 'better-sqlite3'
import { join } from 'node:path'
import { indexDocs } from '../rag/indexer.js'
import type { Conversation, Message, Chunk } from '../types/index.js'

const DB_PATH = process.env['DB_PATH'] ?? join(process.cwd(), 'data.db')

interface PreparedStatements {
  createConv: Statement<[string], Conversation>
  listConvs: Statement<[], Conversation>
  getConv: Statement<[number], Conversation>
  deleteConv: Statement<[number]>
  getMessages: Statement<[number], Message>
  addMessage: Statement<[number, string, string], Message>
  insertChunk: Statement<[string, string, number, string, string]>
  getAllChunks: Statement<[], Chunk>
  countChunks: Statement<[], { count: number }>
}

declare module 'fastify' {
  interface FastifyInstance {
    db: InstanceType<typeof Database>
    stmts: PreparedStatements
  }
}

const dbPlugin: FastifyPluginAsync = async (app) => {
  const db = new Database(DB_PATH)

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      title     TEXT    NOT NULL,
      createdAt TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      conversationId INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role           TEXT    NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      content        TEXT    NOT NULL,
      createdAt      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      source    TEXT    NOT NULL,
      section   TEXT    NOT NULL,
      position  INTEGER NOT NULL,
      content   TEXT    NOT NULL,
      embedding TEXT    NOT NULL
    );
  `)

  const stmts: PreparedStatements = {
    createConv:  db.prepare<[string], Conversation>('INSERT INTO conversations (title) VALUES (?) RETURNING *'),
    listConvs:   db.prepare<[], Conversation>(`
      SELECT c.id, c.title, c.createdAt,
             COUNT(m.id) AS messageCount
      FROM conversations c
      LEFT JOIN messages m ON m.conversationId = c.id
      GROUP BY c.id ORDER BY c.createdAt DESC
    `),
    getConv:     db.prepare<[number], Conversation>('SELECT * FROM conversations WHERE id = ?'),
    deleteConv:  db.prepare<[number]>('DELETE FROM conversations WHERE id = ?'),
    getMessages: db.prepare<[number], Message>('SELECT * FROM messages WHERE conversationId = ? ORDER BY id'),
    addMessage:  db.prepare<[number, string, string], Message>('INSERT INTO messages (conversationId, role, content) VALUES (?, ?, ?) RETURNING *'),
    insertChunk: db.prepare<[string, string, number, string, string]>('INSERT INTO chunks (source, section, position, content, embedding) VALUES (?, ?, ?, ?, ?)'),
    getAllChunks: db.prepare<[], Chunk>('SELECT id, source, section, position, content, embedding FROM chunks'),
    countChunks: db.prepare<[], { count: number }>('SELECT COUNT(*) as count FROM chunks'),
  }

  app.decorate('db', db)
  app.decorate('stmts', stmts)

  app.addHook('onClose', () => { db.close() })

  app.addHook('onReady', async () => {
    const row = stmts.countChunks.get()
    if (row === undefined || row.count === 0) {
      app.log.info('RAG: aucun chunk en base, indexation des documents...')
      try {
        const { files, chunks } = await indexDocs(db, stmts)
        app.log.info(`RAG: Indexed ${chunks} chunks from ${files} files`)
      } catch (err) {
        app.log.warn(
          { err: (err as Error).message },
          'RAG: indexation échouée (docs vides ou Ollama indisponible)'
        )
      }
    } else {
      app.log.info(`RAG: ${row.count} chunks déjà indexés`)
    }
  })
}

export default fp(dbPlugin, { name: 'db' })
export type { PreparedStatements }
