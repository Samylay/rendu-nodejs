# Why This Fits Hexagonal Architecture

## The core promise: the domain never imports infrastructure

Every file under `src/domain/` and `src/application/` is import-clean. Run:

```
grep -r "better-sqlite3\|fastify\|ollama\|@modelcontextprotocol" src/domain src/application
```

Zero results. Business rules are testable without a database, without a running LLM, without an HTTP server.

## The dependency rule is strict and one-directional

```
adapters → application → domain
```

- `domain/` imports nothing external
- `application/ports/` imports only from `domain/`
- `application/use-cases/` imports only ports and domain
- `adapters/` import application + domain + external libs
- `composition/` is the only place that touches all layers

## Every external dependency is behind a port

| External system | Port interface | Adapters |
|---|---|---|
| Ollama LLM | `LlmPort` | `OllamaLlmAdapter` |
| Ollama Embeddings | `EmbeddingPort` | `OllamaEmbeddingAdapter` |
| SQLite conversations | `ConversationRepositoryPort` | `SqliteConversationRepository` |
| SQLite/memory chunks | `ChunkRepositoryPort` | `SqliteChunkRepository`, `InMemoryChunkRepository` |
| Filesystem docs | `DocumentLoaderPort` | `MarkdownDocumentLoader` |
| Tool execution | `ToolExecutorPort` | `BuiltinToolExecutor` |

## Two inbound adapters, zero use-case changes

The MCP server (`src/adapters/inbound/mcp/`) and the Fastify HTTP server (`src/adapters/inbound/http/`) both call the same `RagUseCase`, `AgentLoopUseCase`, etc. The MCP server uses a different outbound adapter for chunks (`InMemoryChunkRepository` instead of SQLite) — the use case itself doesn't know or care. This is the canonical demonstration that ports & adapters works.

## Use cases are pure orchestration

`AgentLoopUseCase.execute()` is an async generator that calls `llm.streamAgentStep()` and `tools.execute()`. It contains zero `fetch()`, zero SQL, zero Fastify types. You can unit-test it by injecting a fake `LlmPort` and a fake `ToolExecutorPort`.

## Composition root is explicit and isolated

`src/composition/container.ts` is the single wiring point. Every `new OllamaLlmAdapter(...)`, `new SqliteChunkRepository(...)` happens there and only there. No hidden globals, no service locators, no circular requires.

## `cosineSimilarity` lives in domain — correctly

It's a pure math function with no I/O, no dependency on storage format. The application layer (`RagUseCase`) calls it. The adapters don't need to know about it.

---

# Code Review & Fixes Applied

A full code review was conducted after the initial migration. Six issues were identified and fixed.

## Fixed: NDJSON stream buffering (`OllamaLlmAdapter.ts`)

**Problem:** The original `parseNdjsonChunk` function split each TCP chunk on `\n` and called `JSON.parse` immediately. TCP segments do not align with JSON newlines — a large streaming response can split a line across two chunks, causing `JSON.parse` to throw and crash the stream intermittently.

**Fix:** Replaced the stateless helper with a `parseNdjsonStream` async generator that maintains a `remainder` string across chunks, only emitting complete newline-terminated lines. The `chunk as ArrayBuffer` cast was also corrected to `chunk as Uint8Array`.

```typescript
async function* parseNdjsonStream(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChunk> {
  let remainder = ''
  for await (const chunk of body) {
    const text = remainder + Buffer.from(chunk as Uint8Array).toString('utf8')
    const lines = text.split('\n')
    remainder = lines.pop() ?? ''
    for (const line of lines) {
      if (line.trim()) yield JSON.parse(line) as OllamaChunk
    }
  }
  if (remainder.trim()) yield JSON.parse(remainder) as OllamaChunk
}
```

## Fixed: `Database` type removed from `Container` interface (`container.ts`, `app.ts`)

**Problem:** `Container` exposed `db: Database.Database`, leaking a `better-sqlite3` infrastructure type through the interface boundary. `app.ts` had to import that type transitively just to call `db.close()` on shutdown.

**Fix:** Replaced with `dispose(): void`. The composition root implements it as `() => db.close()`. The `Database` type is now fully encapsulated inside `container.ts`.

## Fixed: SSE teardown standardized to `request.raw` (`agentRoute.ts`, `ragRoute.ts`)

**Problem:** `agentRoute` used `request.socket.once(...)` with a redundant manual `removeListener` in `finally`; `ragRoute` also used `request.socket`. The other two routes already used `request.raw`. Mixed API surfaces for the same operation.

**Fix:** Both routes now use `request.raw.once('close', ...)`. The redundant `removeListener` in `agentRoute` was removed (`.once` auto-removes its listener).

## Fixed: MCP boot error handling (`mcpServer.ts`)

**Problem:** `await indexDocs.execute()` at startup had no try/catch. If `docs/` was missing or Ollama was unreachable, the process died with an unhandled rejection and no user-visible message.

**Fix:** Wrapped in try/catch with a descriptive `process.stderr.write` on failure, mirroring the pattern in `server.ts`.

## Fixed: `search_docs` argument validation in MCP (`mcpServer.ts`)

**Problem:** MCP tool arguments for `search_docs` were cast directly (`args.query as string`) without validation. A client sending `{ query: 42 }` would pass a number through to `rag.search()`.

**Fix:** Added a Zod schema matching the pattern used by `BuiltinToolExecutor`:

```typescript
const searchDocsSchema = z.object({
  query: z.string().min(1),
  k: z.number().int().positive().optional()
})
```

## Fixed: `sqlite-vec` removed from `package.json`

**Problem:** `sqlite-vec` was listed as a production dependency but never imported anywhere in the source.

**Fix:** Removed from `package.json`.

---

# Remaining limitations

- **`conversationsRoute` SSE + `NotFoundError`**: when the conversation doesn't exist, headers are already sent before the error is detected, so the 404 must be delivered as an SSE error event rather than an HTTP 404. In production, a pre-flight `GET /conversations/:id` check before opening the stream would avoid this.
- **`RagUseCase` optional LLM**: `llm?: LlmPort` is optional to support the MCP process (search-only). Splitting into `RagSearchUseCase` / `RagChatUseCase` would be cleaner at scale; the optional is a pragmatic choice for this scope.

# What would change at scale

- Add inbound port interfaces (`IChatUseCase`, `IAgentLoopUseCase`) so HTTP and MCP adapters depend on abstractions, not concrete use-case classes
- Replace type-assertion SQLite rows (`as Conversation`) with dedicated mapper functions per entity

---

The architecture is solid for its scope. Every anti-pattern is avoided: no ORM in domain, no `req`/`res` in use cases, no raw DB rows returned from use cases, no scattered wiring.
