import type BetterSqlite3 from 'better-sqlite3'
import Database from 'better-sqlite3'

// Typed statement map avoids re-exporting BetterSqlite3 namespace types directly
export interface Statements {
  createConv:   BetterSqlite3.Statement
  listConvs:    BetterSqlite3.Statement
  getConv:      BetterSqlite3.Statement
  updateTitle:  BetterSqlite3.Statement
  deleteConv:   BetterSqlite3.Statement
  getMessages:  BetterSqlite3.Statement
  addMessage:   BetterSqlite3.Statement
  insertChunk:  BetterSqlite3.Statement
  getAllChunks:  BetterSqlite3.Statement
  countChunks:  BetterSqlite3.Statement
  clearChunks:  BetterSqlite3.Statement
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      title     TEXT    NOT NULL,
      createdAt TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      conversationId INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role           TEXT    NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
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
}

export function prepareStatements(db: Database.Database): Statements {
  return {
    createConv:   db.prepare('INSERT INTO conversations (title) VALUES (?) RETURNING *'),
    listConvs:    db.prepare(`
      SELECT c.id, c.title, c.createdAt,
             COUNT(m.id) AS messageCount
      FROM conversations c
      LEFT JOIN messages m ON m.conversationId = c.id
      GROUP BY c.id ORDER BY c.createdAt DESC
    `),
    getConv:      db.prepare('SELECT * FROM conversations WHERE id = ?'),
    updateTitle:  db.prepare('UPDATE conversations SET title = ? WHERE id = ?'),
    deleteConv:   db.prepare('DELETE FROM conversations WHERE id = ?'),
    getMessages:  db.prepare('SELECT * FROM messages WHERE conversationId = ? ORDER BY id'),
    addMessage:   db.prepare('INSERT INTO messages (conversationId, role, content) VALUES (?, ?, ?) RETURNING *'),
    insertChunk:  db.prepare('INSERT INTO chunks (source, section, position, content, embedding) VALUES (?, ?, ?, ?, ?)'),
    getAllChunks:  db.prepare('SELECT id, source, section, position, content, embedding FROM chunks'),
    countChunks:  db.prepare('SELECT COUNT(*) as count FROM chunks'),
    clearChunks:  db.prepare('DELETE FROM chunks'),
  }
}

