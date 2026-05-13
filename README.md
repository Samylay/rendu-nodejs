# nodeai2 — RAG API (TypeScript)

Fastify + SQLite + Ollama RAG server. Streams responses via SSE.

## Requirements

- Node.js ≥ 24
- [Ollama](https://ollama.com) running locally

## Setup

```bash
# Pull required models
ollama pull llama3.2
ollama pull nomic-embed-text

# Install dependencies
npm install
```

## Run

```bash
# Development (auto-restart on change)
npm run dev

# Production
npm run build && npm start
```

Server starts on `http://localhost:3000` by default. Set `PORT` to override.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `OLLAMA_URL` | `http://localhost:11434` | Ollama base URL |
| `OLLAMA_MODEL` | `llama3.2` | Chat model |
| `EMBED_MODEL` | `nomic-embed-text` | Embedding model |
| `DB_PATH` | `./data.db` | SQLite database path |
| `PORT` | `3000` | HTTP port |
| `LOG_LEVEL` | `info` | Pino log level |

## Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/chat` | Single-turn chat (JSON) |
| `POST` | `/chat/stream` | Single-turn chat (SSE) |
| `POST` | `/chat/agent` | Agentic loop with tools (SSE) |
| `POST` | `/chat/rag` | RAG-augmented chat (SSE) |
| `POST` | `/conversations` | Create conversation |
| `GET` | `/conversations` | List conversations |
| `GET` | `/conversations/:id` | Get conversation + messages |
| `DELETE` | `/conversations/:id` | Delete conversation |
| `POST` | `/conversations/:id/messages` | Add message + stream reply (SSE) |
| `POST` | `/rag/search` | Search indexed chunks |
| `POST` | `/rag/reindex` | Re-index `./docs` |

## SSE event format

All streaming endpoints emit newline-delimited JSON events:

```
data: {"type":"token","value":"Hello"}
data: {"type":"done"}
```

Event types: `token`, `done`, `error`, `tool_call`, `tool_result`, `sources`

## Docs / RAG

Place `.md` files in `./docs`. They are chunked and embedded automatically on first start. Trigger manual re-indexing via `POST /rag/reindex`.
