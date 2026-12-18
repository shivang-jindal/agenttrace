import { normalizeRecords, parseJsonl } from "@agenttrace/shared";
import type { IngestResult, ModelPrice, SourceFormat } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { formatFromFlag } from "../formats.ts";
import type { CliIo } from "../io.ts";
import { resolvePricing } from "../pricing.ts";
import { persistEvents } from "../store.ts";

export interface HookOptions {
  dbPath: string;
  server?: string;
  format?: SourceFormat;
  strict?: boolean;
  pricing?: ModelPrice[];
}

export interface HookOutcome {
  code: number;
  result?: IngestResult;
  error?: string;
}

/**
 * Hooks run inside another agent's process. By default a bad payload is
 * swallowed (exit 0) so recording never breaks the agent; --strict opts in
 * to a non-zero exit.
 */
export async function hookFromText(text: string, options: HookOptions): Promise<HookOutcome> {
  try {
    const parsed = parseJsonl(text);
    if (parsed.records.length === 0) {
      throw new Error(parsed.errors[0] ? `invalid JSON: ${parsed.errors[0].message}` : "empty hook payload");
    }
    const normalized = normalizeRecords(parsed.records, { format: options.format });
    if (normalized.events.length === 0) {
      throw new Error(normalized.warnings[0] ?? "no events recognized");
    }
    const result = await persistEvents(normalized.events, {
      dbPath: options.dbPath,
      server: options.server,
      pricing: options.pricing,
    });
    return { code: 0, result };
  } catch (error) {
    return { code: options.strict ? 1 : 0, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function runHook(flags: Flags, io: CliIo): Promise<number> {
  const text = await io.readStdin();
  const strict = flagBool(flags, "strict");
  let pricing: ModelPrice[] = [];
  try {
    pricing = await resolvePricing(flags);
  } catch (error) {
    if (strict) throw error;
    io.stderr(`agenttrace: pricing overrides ignored: ${error instanceof Error ? error.message : String(error)}`);
  }
  const outcome = await hookFromText(text, {
    dbPath: resolveDbPath(flags),
    server: flagString(flags, "server"),
    format: formatFromFlag(flagString(flags, "source")),
    strict,
    pricing,
  });
  if (outcome.result) {
    if (!flagBool(flags, "quiet")) {
      io.stderr(
        `agenttrace: captured ${outcome.result.ingested} event(s) · ${outcome.result.redactions} redaction(s) · ${outcome.result.sessions.length} session(s)`,
      );
    }
  } else if (outcome.error) {
    io.stderr(`agenttrace: hook skipped: ${outcome.error}`);
  }
  return outcome.code;
}
