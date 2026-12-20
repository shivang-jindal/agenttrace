import { readFile } from "node:fs/promises";
import { mergeRedactionHits, normalizeJsonl, redactDeep } from "@agenttrace/shared";
import type { ModelPrice, RedactionHit, Source, SourceFormat } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { decryptText, isEncrypted } from "../crypto.ts";
import { CliError } from "../errors.ts";
import { formatFromFlag } from "../formats.ts";
import type { CliIo } from "../io.ts";
import { requirePassphrase } from "../passphrase.ts";
import { resolvePricing } from "../pricing.ts";
import { persistEvents } from "../store.ts";

export interface ImportOptions {
  dbPath: string;
  server?: string;
  format?: SourceFormat;
  dryRun?: boolean;
  now?: () => number;
  /** Extra model price rules, matched before the built-in table. */
  pricing?: ModelPrice[];
}

export interface ImportSummary {
  source: Source;
  ingested: number;
  skipped: number;
  redactions: number;
  redactionRules: RedactionHit[];
  sessions: string[];
  warnings: string[];
  dryRun: boolean;
}

export async function importLogText(text: string, options: ImportOptions): Promise<ImportSummary> {
  const normalized = normalizeJsonl(text, { format: options.format, now: options.now });
  const warnings = [...normalized.warnings];

  if (normalized.events.length === 0) {
    return {
      source: normalized.source,
      ingested: 0,
      skipped: 0,
      redactions: 0,
      redactionRules: [],
      sessions: [],
      warnings,
      dryRun: options.dryRun ?? false,
    };
  }

  if (options.dryRun) {
    let redactions = 0;
    let rules: RedactionHit[] = [];
    for (const event of normalized.events) {
      const data = redactDeep(event.data);
      const meta = event.meta ? redactDeep(event.meta) : undefined;
      redactions += data.count + (meta?.count ?? 0);
      rules = mergeRedactionHits(rules, data.hits, meta?.hits);
    }
    return {
      source: normalized.source,
      ingested: normalized.events.length,
      skipped: 0,
      redactions,
      redactionRules: rules,
      sessions: normalized.sessions,
      warnings,
      dryRun: true,
    };
  }

  const result = await persistEvents(normalized.events, {
    dbPath: options.dbPath,
    server: options.server,
    pricing: options.pricing,
  });
  return {
    source: normalized.source,
    ingested: result.ingested,
    skipped: result.skipped,
    redactions: result.redactions,
    redactionRules: result.redactionRules,
    sessions: result.sessions,
    warnings: [...warnings, ...result.warnings],
    dryRun: false,
  };
}

/** Read an import file, transparently decrypting an encrypted one. */
function importText(data: Buffer): string {
  if (!isEncrypted(data)) return data.toString("utf8");
  try {
    return decryptText(data, requirePassphrase());
  } catch (error) {
    throw new CliError(`cannot decrypt import file: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function runImport(positionals: string[], flags: Flags, io: CliIo): Promise<number> {
  const file = positionals[0];
  if (!file) {
    throw new CliError("usage: agenttrace import <file.jsonl | -> [--source auto|opencode|claude-code|generic|hook] [--db path] [--server url] [--dry-run] [--json]");
  }
  const text = file === "-" ? await io.readStdin() : importText(await readFile(file));
  const summary = await importLogText(text, {
    dbPath: resolveDbPath(flags),
    server: flagString(flags, "server"),
    format: formatFromFlag(flagString(flags, "source")),
    dryRun: flagBool(flags, "dry-run"),
    pricing: await resolvePricing(flags),
  });

  if (flagBool(flags, "json")) {
    io.stdout(JSON.stringify(summary, null, 2));
  } else {
    const verb = summary.dryRun ? "Would import" : "Imported";
    io.stdout(
      `${verb} ${summary.ingested} event(s) across ${summary.sessions.length} session(s) · ${summary.redactions} redaction(s) · ${summary.skipped} skipped`,
    );
    io.stdout(`source: ${summary.source}`);
    if (summary.redactionRules.length > 0) {
      io.stdout(`redacted: ${summary.redactionRules.map((hit) => `${hit.rule} (${hit.count})`).join(", ")}`);
    }
    for (const warning of summary.warnings) io.stderr(`  ! ${warning}`);
  }

  return summary.ingested > 0 ? 0 : 1;
}
