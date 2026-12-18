# Architecture

AgentTrace records what an AI coding agent did, in a form you can replay and inspect later, without sending anything off the machine.

## Goals and non-goals

**Goals**

- Accept heterogeneous agent logs and produce one typed event model.
- Redact common secrets before anything is persisted.
- Store everything in a single portable SQLite file.
- Expose a small HTTP API and a UI that make a session understandable in seconds.
- Stay dependency-light and runnable with Node 24 alone.

**Non-goals**

- Multi-user hosting, authentication, cloud sync, or a hosted service.
- Byte-exact preservation of every vendor log format.
- Billing-grade cost accounting.
- A general observability platform (no OpenTelemetry collector, no metrics backend).

## Packages

```text
shared  ── domain types, validators, redaction, diff, pricing, adapters, comparison, views
   ▲
   ├── server ── Express API + node:sqlite storage + projections + exports
   ├── cli    ── import / hook / serve / export / list / stats
   └── client ── React UI consuming the HTTP API
```

`shared` has no runtime dependencies. `server` depends only on Express and `shared`. `cli` depends on `server` and `shared` (it opens the same SQLite file or talks to a running server). `client` depends on React and `shared` types/helpers.

## Event model

Every stored event is a canonical schema-v1 envelope:

```json
{
  "id": "evt_...",
  "schemaVersion": 1,
  "sessionId": "ses_...",
  "seq": 2,
  "ts": "2026-01-02T10:00:02.000Z",
  "type": "tool.call",
  "actor": "assistant",
  "data": { "toolCallId": "toolu_1", "name": "Bash", "input": { "command": "npm test" } },
  "meta": {}
}
```

Types: `session.start`, `session.end`, `prompt`, `tool.call`, `tool.result`, `file.edit`, `token.usage`, `error`. `data` is a discriminated payload validated per type by `shared/src/events.ts`.

The envelope schema version is independent from SQLite migration versions. A stored event is immutable; projections (`spans`, `file_changes`, session counters) are derived at ingest.

## Ingestion pipeline

1. **Parse** - `parseJsonl` accepts JSON Lines or a single JSON array/object and reports bad lines without aborting.
2. **Detect** - `detectFormat` inspects the first decisive record: canonical, Claude Code, OpenCode-style, hook, or generic.
3. **Normalize** - an adapter emits canonical events through an `EventEmitter` that assigns a per-session sequence. Adapters track tool-call names, coalesce streaming text, and coalesce cumulative token updates per message so one message is not counted many times.
4. **Validate** - each event is checked against the envelope and its type-specific payload.
5. **Redact** - every string in `data` and `meta` is walked; hits are counted per rule and merged into the event's redaction breakdown.
6. **Re-validate** - the redacted event must still satisfy the schema.
7. **Persist** - inside one `BEGIN IMMEDIATE` transaction:
   - ensure the session exists once per batch (placeholder titles are replaced by the first user prompt);
   - assign `seq = max(seq) + 1` per session;
   - insert the event (`INSERT OR IGNORE` on duplicate ID), keeping its redaction breakdown;
   - update session counters (tokens, cost, status, redactions, duration);
   - project a tool span from call/result pairs;
   - project file changes and distinct file counts (paths are loaded once per session).

Ingest is idempotent per event ID and safe to run on a log that was already imported.

## Storage schema

| Table | Role |
| --- | --- |
| `schema_migrations` | Applied migration version/name/time |
| `sessions` | One row per agent run; denormalized counters for fast lists |
| `events` | Canonical events; `UNIQUE(session_id, seq)`; JSON payload plus redaction count and per-rule `redaction_json` |
| `spans` | Tool-call projection; `UNIQUE(session_id, tool_call_id)` |
| `file_changes` | File-edit projection with patch text |

Invariants:

- Foreign keys are on; deleting a session cascades to events, spans and file changes.
- `seq` is per session and monotonic; it is the timeline order.
- Session `started_at` is the minimum event time, `ended_at` the latest recorded end.
- Token counters are sums of `token.usage` events; `cost_usd` uses an explicit event cost when present, otherwise a list-price estimate. Custom rules loaded from `--pricing` / `$AGENTTRACE_PRICING` are matched before the built-in table.
- File count counts distinct paths, not edit events.

## HTTP API

`server/src/app.ts` composes routers. Handlers are synchronous over SQLite, so no async pool is needed. Errors are `ApiError` instances rendered as:

```json
{ "error": { "code": "session_not_found", "message": "Session ses_x was not found" } }
```

The server also serves `client/dist` when it exists, with an SPA fallback for non-API GETs, and a small landing page otherwise. CORS is permissive because the service is local-only; see the security policy. Session exports are rendered in `shared` as JSON, Markdown or a standalone HTML page, and served as attachments.

## UI data flow

- `useAsync` wraps fetch with an `AbortController`, loading/error/data state, and manual reload.
- `App` owns session filters and selection. The session list is fetched on filter changes; `GlobalSearch` searches all sessions through `/api/search` and opens a hit's session; `StatsFooter` shows local totals from `/api/stats`.
- `SessionDetail` fetches one session + aggregates, then renders tabs:
  - **Timeline** fetches events and spans, draws a proportional waterfall, indexes tool events by call id once, disables rows with no matching event, and feeds the selected event to the inspector.
  - **Tools** fetches spans, ranks the slowest calls (or timeline order), filters by tool and status, and expands a call's input/output/error.
  - **Files** fetches file changes, filters by path, and renders collapsible diff blocks.
  - **Events** fetches filtered events with a debounced search, pages with Load more, and renders a table plus inspector.
- A session can be deleted from the detail header behind an explicit confirmation; the list and totals refresh afterwards.
- Theme preference is stored in `localStorage` and applied as `data-theme` on `<html>`; CSS custom properties provide light/dark tokens.
- Loading, empty and error states are explicit components, not blank screens.

## Adapters

| Adapter | Input shape |
| --- | --- |
| `claude` | Claude Code stream-json / JSONL: `system` init, `assistant` content blocks, `user` tool results, `result` |
| `opencode` | `session.*`, `message.updated`, `message.part.updated` (text/tool/step-finish/patch) |
| `hook` | One hook payload: `hook_event_name`, `tool_name`, `tool_input`, `tool_response`, `session_id` |
| `generic` | Flat canonical-ish records: `{ sessionId, type, ...payload }` |
| canonical | Already-valid schema-v1 envelopes |

Unknown records become warnings, never silent fake events.

## Failure handling

- Invalid JSONL lines are warnings; valid lines still import.
- Invalid events are skipped and reported in the ingest result.
- Hooks default to exit `0` so recording never breaks the agent; `--strict` opts into failure.
- API ingest validates the body and returns structured 400/404/500 errors.
- Transactions roll back on unexpected storage errors.

## Testing

- `shared`: pure unit tests for validators, redaction rules, diff, pricing, and each adapter.
- `server`: in-memory SQLite for migrations, ingest, queries, aggregates, search; real HTTP requests against an ephemeral Express listener.
- `client`: jsdom + Testing Library for component behavior, keyboard tabs, theme, and an App smoke test with mocked fetch.
- `cli`: real temp SQLite files, hook stdin text, export output, and an ephemeral server.

No test requires network access or a pre-populated database.

## Extension points

- **New log format**: add `shared/src/adapters/<name>.ts` returning `NormalizeResult`, extend `detectFormat`, export it, add fixture tests.
- **New event type**: extend `EVENT_TYPES`, `EventDataMap`, and `EVENT_DATA_SCHEMAS`; update projections and exports if needed.
- **New API route**: add a storage function first, then a router under `server/src/routes`, then an API test.
- **New UI tab**: add the component, fetch through `client/src/api.ts`, register it in `SessionDetail`'s tab list, and add a test.
- **New redaction rule**: add to `REDACTION_RULES`, include a positive and a negative test, and keep the rule ordered before broader patterns.
