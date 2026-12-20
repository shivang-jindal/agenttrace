# AgentTrace

**The flight recorder for AI coding agents - local-first, replayable, zero cloud.**

[![CI](https://github.com/shivang-jindal/agenttrace/actions/workflows/ci.yml/badge.svg)](https://github.com/shivang-jindal/agenttrace/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

AgentTrace ingests the messy JSONL that coding agents emit, normalizes it into one typed event schema, redacts secrets, and stores it in SQLite. A local Express API and React UI let you replay a session: tool-call waterfall, token and cost panels, file diffs, and a raw event inspector.

It is a single-developer tool that runs entirely on your machine. No account, no telemetry, no cloud database.

## Features

- **Heterogeneous ingestion** - Claude Code JSONL, OpenCode-style event streams, agent hook payloads, and generic/canonical JSONL, normalized into schema v1 events: `session.start`, `session.end`, `prompt`, `tool.call`, `tool.result`, `file.edit`, `token.usage`, `error`.
- **Redaction before storage** - provider API keys, GitHub/Slack/Google/AWS tokens, JWTs, bearer tokens, private-key blocks, URL credentials, `*_TOKEN=` style assignments, and email addresses are replaced with typed markers. Counts and the rules that fired are stored per event and per session, and shown in the UI, the CLI and the Markdown export.
- **SQLite by default** - the server uses Node 24's built-in `node:sqlite` (`DatabaseSync`), with versioned migrations, WAL mode, foreign keys, and per-session sequence numbers. No native SQLite dependency.
- **Session analytics** - token totals, list-price cost estimates, tool durations (count, total, average, max, errors), file-change totals, event-type counts, and a per-rule redaction report.
- **Session comparison** - `agenttrace diff <a> <b>` (and `GET /api/sessions/:id/compare/:otherId`) lines up two runs: tokens, cost, duration, per-tool time and the files each one touched, as Markdown or JSON.
- **Live tail** - `agenttrace tail <session-id>` follows a session from the local database or a running server, printing new events as they arrive and stopping at `session.end`; `--after`, `--interval`, `--once` and `--json` control it.
- **Pricing overrides** - correct a model's list price without editing the source: `--pricing pricing.json` (or `$AGENTTRACE_PRICING`) adds rules that are matched before the built-in table, and `agenttrace pricing` shows the effective table or resolves one model.
- **Replay UI** - filterable session list, tool waterfall with durations and status, a Tools tab that ranks the slowest calls and filters by tool/status, token/cost panel, redaction report, expandable diff viewer with a path filter, event inspector, global search across sessions, JSON/Markdown export buttons, dark and light themes, keyboard-accessible tabs, and responsive layout.
- **CLI for everything** - `import`, `hook`, `serve`, `export`, `list`, and `stats`, with `--db`, `--server`, `--json`, `--dry-run` and `--strict` where they make sense.
- **Real exports** - session JSON bundles, human-readable Markdown with summary tables, token and redaction tables, tool stats, diffs, and the full timeline, and a self-contained HTML page for sharing (inline styles, no scripts, no external requests) with `--no-prompts`, `--no-tool-details` and `--no-patches` to trim what it shows.
- **Optional encryption at rest** - `export --encrypt` and `encrypt`/`decrypt` wrap files in AES-256-GCM (scrypt from `NEX_AGENTTRACE_PASSPHRASE`); `import` decrypts them transparently.
- **Tested** - 193 automated tests across domain logic, SQLite storage, HTTP API, CLI and React components.

## Architecture

```mermaid
flowchart LR
  subgraph Agents
    OC[OpenCode event stream]
    CC[Claude Code JSONL]
    HK[Hook payload on stdin]
    GEN[Generic / canonical JSONL]
  end

  subgraph CLI["cli · agenttrace"]
    DETECT[Format detection]
    NORM[Normalize · schema v1]
    REDACT[Redaction rules]
  end

  subgraph Server["server · Express 5"]
    ING[Ingest service]
    API[REST API]
    DB[(SQLite · node:sqlite)]
  end

  subgraph Shared["shared"]
    TYPES[Event types + validators]
    RENDER[Views · Markdown export]
    UTIL[Diff · pricing · formatting]
  end

  UI["client · React + Vite"]
  EXPORT[JSON / Markdown export]

  OC --> DETECT
  CC --> DETECT
  HK --> DETECT
  GEN --> DETECT
  DETECT --> NORM --> REDACT --> ING --> DB
  REDACT --> EXPORT
  DB --> API --> UI
  API --> EXPORT
  TYPES -.-> NORM
  TYPES -.-> ING
  RENDER -.-> API
  UTIL -.-> ING
```

- `shared/` is the pure domain layer: event types, a dependency-free validator, redaction rules, line diff, pricing estimates, view types, export renderers, and log adapters. No runtime dependencies.
- `server/` owns storage and HTTP: Express 5 routes, `node:sqlite` migrations, ingest/redaction, aggregates, search, and exports.
- `client/` is React 19 + Vite 7 with plain CSS design tokens. No Tailwind, no external fonts.
- `cli/` is the `agenttrace` command, written in TypeScript and executed by Node's native type stripping.

See [docs/architecture.md](docs/architecture.md) for the data flow, schema, and extension points.

## Quickstart

Requirements: **Node.js 24+** and npm 11+ (Node 24 provides `node:sqlite` and native TypeScript type stripping).

```bash
git clone https://github.com/shivang-jindal/agenttrace.git
cd agenttrace
npm install
npm run build

npx agenttrace import examples/demo-session.jsonl
npx agenttrace serve
# open http://127.0.0.1:4318
```

`import` prints how many events were stored, across how many sessions, and how many values were redacted. `serve` boots the API and the built UI from `client/dist`.

For development with hot reload:

```bash
npm run dev   # Express on :4318, Vite on :5173 (proxying /api)
```

## CLI

```text
agenttrace <command> [options]

import <file.jsonl | ->   Normalize and store an agent log
hook                      Read one JSON event from stdin (for agent hooks)
serve                     Start the API and the built UI
export <session-id>       Export a session as JSON, Markdown or HTML
encrypt <file> [--yes]    Encrypt a file at rest (original kept as <file>.bak)
decrypt <file> [--yes]    Convert an encrypted file back to plaintext
diff <a> <b>              Compare two sessions: tokens, cost, tools, files
list                      List stored sessions
pricing                   Show effective model prices, or resolve one with --model
tail <session-id>         Follow a session and print new events as they arrive
stats                     Show local totals
help                      Show help
```

Common flags: `--db <path>` (default `~/.agenttrace/agenttrace.db` or `$AGENTTRACE_DB`), `--server <url>` (use a running server instead of the local DB; honored by `import`, `export`, `diff`, `tail`, `list`, `stats` and `hook`), `--source <fmt>` (`auto`, `opencode`, `claude-code`, `generic`, `hook`, `canonical`), `--pricing <file>` (extra model price rules; also `$AGENTTRACE_PRICING`), `--json`, `--dry-run`, `--strict`, `--encrypt` (export). `tail` also takes `--after <seq>`, `--interval <ms>` and `--once`.

```bash
# Import a Claude Code transcript and redact before writing
npx agenttrace import ~/.claude/projects/demo.jsonl

# Record a hook payload; never writes to stdout, never breaks the agent by default
cat event.json | npx agenttrace hook

# Export one session
npx agenttrace export ses_abc123 --format markdown --out session.md

# Inspect
npx agenttrace list --source claude-code
npx agenttrace stats
```

### Pricing overrides

Costs are list-price estimates. If a model is missing or your contract differs,
write a pricing file and pass it to `import`, `hook` or `serve` (or set
`$AGENTTRACE_PRICING`):

```json
{
  "models": [
    { "pattern": "claude-sonnet", "label": "My contract", "inputPerMTok": 1, "outputPerMTok": 2,
      "cacheReadPerMTok": 0.1, "cacheWritePerMTok": 1 }
  ]
}
```

Rules are regular expressions matched case-insensitively, top to bottom,
before the built-in table; a bare array works too. `cacheReadPerMTok` and
`cacheWritePerMTok` default to `0`. Unknown keys and malformed rules are
rejected rather than silently ignored. Pricing is applied when events are
ingested, so re-import into a fresh database to recompute an existing session.

```bash
npx agenttrace pricing --model claude-sonnet-4-5
npx agenttrace pricing --json
npx agenttrace import session.jsonl --pricing pricing.json
```

### Compare two sessions

`diff` puts two runs side by side and reports the deltas:

```bash
npx agenttrace diff ses_before ses_after              # Markdown
npx agenttrace diff ses_before ses_after --json       # the full comparison object
npx agenttrace diff ses_before ses_after --out cmp.md
```

The report covers headline metrics (events, tool calls, files, redactions,
duration, cost), every token kind, per-tool calls and time, and files grouped
into touched-by-both, only-in-A and only-in-B. `--server` reads the two sessions
from a running API instead of the local database.

### Share a session

`export --format html` writes one standalone page you can open from disk, send
to a teammate or archive: inline CSS, no scripts, no external requests, and a
light theme when the reader's system prefers one. Everything shown was already
redacted at ingest; the flags below only trim what is displayed.

```bash
npx agenttrace export ses_123 --format html --out session.html
npx agenttrace export ses_123 --format html --no-prompts --no-tool-details --no-patches --out minimal.html
```

The same page is served by the API: `GET /api/sessions/:id/export?format=html`
(optionally `prompts=false`, `toolDetails=false`, `patches=false`).

### Tail a running session

`tail` follows one session and prints each new event once, in sequence order:

```bash
npx agenttrace tail ses_123                 # follow until session.end
npx agenttrace tail ses_123 --after 42      # start after a sequence number
npx agenttrace tail ses_123 --once --json   # one page, one JSON object per line
npx agenttrace tail ses_123 --server http://127.0.0.1:4318
```

It polls every second by default (`--interval <ms>`), exits at `session.end` or
after `--once`, and never rewrites or deletes anything.

The hook command exits `0` on bad input unless `--strict` is passed, so a malformed log cannot break the agent that invoked it. It writes status to stderr only.

## HTTP API

The server binds to `127.0.0.1:4318` by default. All responses are JSON unless noted.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Version, schema version, UI build status |
| `GET` | `/api/sessions` | List/filter sessions (`q`, `source`, `status`, `from`, `to`, `sort`, `limit`, `offset`) |
| `GET` | `/api/sessions/:id` | Session summary plus aggregates |
| `DELETE` | `/api/sessions/:id` | Delete a session and cascade its events |
| `GET` | `/api/sessions/:id/events` | Event timeline (`type`, `actor`, `q`, `after`, `limit`, `offset`) |
| `GET` | `/api/sessions/:id/spans` | Tool-call spans with durations and status |
| `GET` | `/api/sessions/:id/files` | File changes with patches |
| `GET` | `/api/sessions/:id/aggregates` | Tokens, cost estimate, tools, files, redaction rules, counts |
| `GET` | `/api/sessions/:id/export?format=json\|markdown\|html` | Downloadable export |
| `GET` | `/api/sessions/:id/compare/:otherId` | Compare two sessions (tokens, cost, tools, files) |
| `GET` | `/api/search?q=...` | Search event payloads and session titles |
| `GET` | `/api/stats` | Local totals, sources, top tools |
| `POST` | `/api/ingest` | Ingest `{ "events": [...] }` (or a bare array) |

`POST /api/ingest` validates and redacts again server-side, even if the caller already did.

## Data model

SQLite schema, three migrations:

- `schema_migrations` - applied migration versions.
- `sessions` - one row per agent run: title, source, model, cwd, status, start/end time, event count, token counters, cost estimate, redaction count, file count, tool-call count.
- `events` - canonical schema v1 events, one JSON payload each, with a per-session `seq`, a redaction count and the per-rule redaction breakdown, and indexes for timeline/search.
- `spans` - tool calls projected from `tool.call`/`tool.result` pairs: status, start/end, duration, input, output, error.
- `file_changes` - file edits projected from `file.edit`: path, change kind, additions/deletions, unified diff patch.

The canonical event schema version (`SCHEMA_VERSION = 1`) is separate from the database migration version. Sequence numbers are assigned by the database on ingest, so re-importing a log can never overwrite an existing event. Duplicate event IDs are skipped.

## Privacy

AgentTrace is local-first by design:

- Data is written to `~/.agenttrace/agenttrace.db` (or the path you pass with `--db`). Nothing is uploaded.
- There is no telemetry, analytics, account system, or cloud sync.
- The only network surface is the local HTTP server you start explicitly with `serve`/`startServer`; it binds to `127.0.0.1` by default.
- Redaction runs before persistence in the CLI and again in the API ingest path. Redaction counts and the rules that fired are shown in the CLI output, the API, the session UI, and the Markdown export.
- Exports are plain files written where you ask, unless you pass `--encrypt` (see [Encryption at rest](#encryption-at-rest)). Treat the SQLite database and plaintext exports as sensitive: they contain your prompts, tool output, file paths, and any secret that redaction did not catch.

Redaction is **pattern-based and best-effort**, not a guarantee. See the limits below.

## Encryption at rest

Exports and other files can be encrypted with AES-256-GCM, keyed from a passphrase via scrypt. Set `NEX_AGENTTRACE_PASSPHRASE` (or type it at the prompt when running in a terminal):

```bash
export NEX_AGENTTRACE_PASSPHRASE="a long passphrase"

# Encrypt an export as it is written
npx agenttrace export ses_123 --format json --out session.json.enc --encrypt

# Encrypt (or decrypt) an existing file; the original is kept as <file>.bak
npx agenttrace encrypt session.jsonl --yes
npx agenttrace decrypt session.json.enc --yes

# import detects an encrypted log and decrypts it
npx agenttrace import session.jsonl
```

Encrypted files start with a `NEXENC1` header, so they are recognisable and never parsed as plaintext. A wrong passphrase or a modified file fails the GCM authentication check and the command errors out - there is no silent fallback. `encrypt`/`decrypt` ask for confirmation (unless `--yes`), keep the original as `.bak` and never delete or overwrite an existing `.bak`.

Honest limits:

- **The SQLite database is not encrypted by this.** SQLite needs random access and a WAL, so a whole-file cipher cannot wrap it while it is open. Use full-disk encryption (BitLocker, FileVault, LUKS) for `agenttrace.db`.
- It protects a stolen file (a backup, a synced folder, a shared export). It does not protect a compromised machine: while a command runs, the passphrase and the decrypted content are in memory.
- The passphrase is not stored anywhere. Lose it and the file is gone - there is no recovery.
- The `.bak` left by `encrypt` holds the original; delete it once you are satisfied.
- `import -` (stdin) is plaintext only; encrypted logs must come from a file.


## Limits

- **No authentication.** The API is meant for localhost. Do not expose it on a public interface; if you bind it elsewhere, put your own auth/reverse proxy in front.
- **Redaction is heuristic.** Novel key formats, binary/blob payloads, secrets split across lines, or a secret embedded in an unusual encoding can survive. Review your database before sharing it.
- **Adapters follow moving targets.** Agent log formats change. Unknown records are skipped with warnings rather than guessed at; OpenCode streaming updates are coalesced, so the timeline is normalized rather than byte-identical to the source.
- **Cost is an estimate.** It uses a small public list-price table by model family, not your contract or invoice. Cache accounting is approximate; reasoning tokens are treated as a subset of output.
- **Text is capped.** Prompt and tool text are truncated at 20k characters per field by the adapters; tool output can be large, and there is no blob store.
- **Lists are paged, not virtualized.** The timeline and event tab load explicit pages with a Load more control, and the spans and file changes for one session are returned in full. Very large sessions stay responsive but are not fully virtualized.
- **Single writer.** SQLite in WAL mode is excellent for one developer on one machine; it is not a multi-tenant service.
- **No cloud/team features.** No sync, sharing, hosted replay, or OpenTelemetry export yet.
- **Node 24 required.** `node:sqlite` and native TS execution are the reasons; older Node versions are not supported.
- **Windows Application Control.** On locked-down machines, Rollup's native binary may be blocked; see [CONTRIBUTING.md](CONTRIBUTING.md) for the wasm workaround. Never commit `node_modules`.

## Development

```bash
npm install
npm run typecheck   # all four packages
npm test            # shared 64, server 37, client 45, cli 47
npm run build       # production UI into client/dist
npm run dev         # API + Vite dev server
```

Server and CLI run TypeScript directly with Node's type stripping, so those packages use explicit `.ts` import extensions and avoid unsupported syntax (enums, parameter properties, namespaces). Client code is bundled by Vite.

## Project layout

```text
agenttrace/
├─ shared/      domain types, validators, redaction, diff, pricing, adapters
├─ server/      Express API, SQLite storage, migrations, aggregates, exports
├─ client/      React + Vite UI, design tokens, component tests
├─ cli/         the agenttrace command
├─ examples/    demo-session.jsonl
├─ docs/        architecture notes
├─ scripts/     development runner
└─ .github/     CI workflow
```

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first, and report security problems privately per [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 AgentTrace contributors
