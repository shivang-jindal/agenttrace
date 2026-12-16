# Contributing to AgentTrace

Thanks for helping. AgentTrace is a small, local-first tool, and the bar is simple: real implementations, honest tests, no stubs.

## Setup

Requirements: Node.js 24+ and npm 11+.

```bash
npm install
npm run typecheck
npm test
npm run build
```

`npm run dev` starts the Express API on `:4318` and Vite on `:5173` (proxying `/api`).

## Repository conventions

- `shared/` has **no runtime dependencies**. Validation is hand-written in `shared/src/schema.ts`; redaction, diffing and pricing are pure functions.
- `server/` uses **`node:sqlite` only** - no `better-sqlite3`, no Postgres, no ORM. SQL lives in `server/src/storage/*` and migrations in `server/src/migrations.ts`.
- `client/` is React + Vite with **plain CSS design tokens** (`client/src/styles/tokens.css`). No Tailwind, no external fonts, no UI kit.
- `cli/` runs through **Node native type stripping**. That means:
  - relative imports include the `.ts` extension;
  - no `enum`, `namespace`, decorators, or constructor parameter properties;
  - prefer `import type` for type-only imports.
- Keep responses and UI copy free of filler. Say what a feature does and what it does not do.

## Tests

Each package has a `tests/` directory and runs with Vitest:

| Package | Tests | Notes |
| --- | ---: | --- |
| `shared` | 44 | validators, redaction, diff, pricing, adapters |
| `server` | 31 | in-memory SQLite, storage, aggregates, search, export, HTTP API |
| `client` | 17 | jsdom + Testing Library component and app smoke tests |
| `cli` | 21 | args, import, hook, export, serve |

Add tests for behavior changes. Server tests use `:memory:` databases; CLI tests use temp directories and clean them up.

**Never use real secrets, tokens, or customer data in fixtures.** Synthetic strings are enough to exercise redaction.

## Pull requests

- One logical change per PR, with a short description of the user-visible effect.
- Run `npm run check` (typecheck + tests) before pushing; CI also builds the client.
- Update the README or `docs/architecture.md` when the CLI, API, schema, or privacy behavior changes.
- Use clear commit messages, e.g. `server: add file-change totals to aggregates`.

## Windows and locked-down machines

Some Windows machines enforce Application Control policies that block Rollup's native binary (`.node`). Vite/Vitest then fail with `ERR_DLOPEN_FAILED`. Workaround, from the repository root:

```powershell
npm install --no-save --ignore-scripts @rollup/wasm-node@4
Move-Item node_modules/rollup node_modules/rollup.native-bak
Copy-Item -Recurse node_modules/@rollup/wasm-node node_modules/rollup
```

This only affects your local `node_modules`. Never commit `node_modules`, and do not add the wasm package to `package.json`.

## Privacy

AgentTrace stores prompts, tool output, paths, and whatever redaction misses. When contributing:

- keep the default binding on localhost;
- do not add telemetry or outbound calls without an explicit opt-in and documentation;
- redact before persisting, not only before displaying;
- do not weaken redaction tests to make output prettier.

## Security

Do not open a public issue for a vulnerability. See [SECURITY.md](SECURITY.md).
