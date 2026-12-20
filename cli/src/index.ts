#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./args.ts";
import { runDiff } from "./commands/diff.ts";
import { runEncrypt } from "./commands/encrypt.ts";
import { runExport } from "./commands/export.ts";
import { runHook } from "./commands/hook.ts";
import { runImport } from "./commands/import.ts";
import { runList } from "./commands/list.ts";
import { runPricing } from "./commands/pricing.ts";
import { runServe } from "./commands/serve.ts";
import { runStats } from "./commands/stats.ts";
import { runTail } from "./commands/tail.ts";
import { CliError } from "./errors.ts";
import { defaultIo } from "./io.ts";
import type { CliIo } from "./io.ts";

export const VERSION = "0.1.0";

export function helpText(): string {
  return `agenttrace ${VERSION} - the flight recorder for AI coding agents

Usage: agenttrace <command> [options]

Commands:
  import <file.jsonl | ->   Normalize and store an agent log
  hook                      Read one JSON event from stdin (for agent hooks)
  serve                     Start the API and the built UI
  export <session-id>       Export a session as JSON, Markdown or HTML
  encrypt <file> [--yes]    Encrypt a file at rest (original kept as <file>.bak)
  decrypt <file> [--yes]    Convert an encrypted file back to plaintext
  diff <a> <b>              Compare two sessions: tokens, cost, tools, files
  list                      List stored sessions
  pricing                   Show effective model prices (--model to resolve one)
  tail <session-id>         Follow a session and print new events as they arrive
  stats                     Show local totals
  help                      Show this help

Common options:
  --db <path>       SQLite file (default: ~/.agenttrace/agenttrace.db or $AGENTTRACE_DB)
  --server <url>    Send or read through a running agenttrace server instead
  --source <fmt>    auto | opencode | claude-code | generic | hook | canonical
  --pricing <file>  Extra model price rules (default: $AGENTTRACE_PRICING)
  --json            Machine-readable output
  --dry-run         Parse and redact without writing (import)
  --strict          Hook exits non-zero on bad input
  --encrypt         Encrypt the output (export; needs --out and NEX_AGENTTRACE_PASSPHRASE)
  -h, --help        Show help
  -v, --version     Show version

Encryption:
  Set NEX_AGENTTRACE_PASSPHRASE to encrypt files at rest (AES-256-GCM,
  scrypt key derivation). Encrypted files start with a NEXENC1 header and
  are decrypted transparently by import. The SQLite database is not
  encrypted - use full-disk encryption for it.

Examples:
  agenttrace import ~/.claude/projects/demo.jsonl
  cat event.json | agenttrace hook
  agenttrace serve --port 4318
  agenttrace export ses_123 --format markdown --out session.md
  agenttrace export ses_123 --format json --out session.json.enc --encrypt
  agenttrace encrypt notes.jsonl --yes
`;
}

export async function runCli(argv: string[], io: CliIo = defaultIo): Promise<number> {
  const parsed = parseArgs(argv);

  if (parsed.flags.version) {
    io.stdout(`agenttrace ${VERSION}`);
    return 0;
  }
  if (parsed.flags.help || parsed.command === undefined || parsed.command === "help") {
    io.stdout(helpText());
    return 0;
  }

  try {
    switch (parsed.command) {
      case "import":
        return await runImport(parsed.positionals, parsed.flags, io);
      case "hook":
        return await runHook(parsed.flags, io);
      case "serve":
        return await runServe(parsed.flags, io);
      case "export":
        return await runExport(parsed.positionals, parsed.flags, io);
      case "encrypt":
        return await runEncrypt(parsed.positionals, parsed.flags, io, "encrypt");
      case "decrypt":
        return await runEncrypt(parsed.positionals, parsed.flags, io, "decrypt");
      case "diff":
        return await runDiff(parsed.positionals, parsed.flags, io);
      case "list":
      case "sessions":
        return runList(parsed.flags, io);
      case "pricing":
        return runPricing(parsed.flags, io);
      case "tail":
        return await runTail(parsed.positionals, parsed.flags, io);
      case "stats":
        return runStats(parsed.flags, io);
      default:
        io.stderr(`agenttrace: unknown command "${parsed.command}"`);
        io.stderr("run `agenttrace help` for usage");
        return 1;
    }
  } catch (error) {
    if (error instanceof CliError) {
      io.stderr(`agenttrace: ${error.message}`);
      return error.exitCode;
    }
    io.stderr(`agenttrace: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

function sameFile(a: string, b: string): boolean {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return resolve(a) === resolve(b);
  }
}

const entry = process.argv[1];
if (entry && sameFile(entry, fileURLToPath(import.meta.url))) {
  process.exitCode = await runCli(process.argv.slice(2));
}
