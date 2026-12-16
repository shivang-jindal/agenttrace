import { validateEvent } from "../events.ts";
import type { TraceEvent } from "../events.ts";
import { normalizeClaude } from "./claude.ts";
import { EventEmitter } from "./common.ts";
import type { NormalizeContext, NormalizeResult } from "./common.ts";
import { detectFormat } from "./detect.ts";
import type { SourceFormat } from "./detect.ts";
import { normalizeGeneric } from "./generic.ts";
import { normalizeHook } from "./hook.ts";
import { parseJsonl } from "./jsonl.ts";
import { normalizeOpencode } from "./opencode.ts";

export * from "./claude.ts";
export * from "./common.ts";
export * from "./detect.ts";
export * from "./generic.ts";
export * from "./hook.ts";
export * from "./jsonl.ts";
export * from "./opencode.ts";

export interface NormalizeOptions extends NormalizeContext {
  format?: SourceFormat;
}

function sessionsOf(events: TraceEvent[]): string[] {
  return [...new Set(events.map((event) => event.sessionId))];
}

function resequence(events: TraceEvent[]): TraceEvent[] {
  const counters = new Map<string, number>();
  return events.map((event) => {
    const seq = (counters.get(event.sessionId) ?? 0) + 1;
    counters.set(event.sessionId, seq);
    return { ...event, seq } as TraceEvent;
  });
}

function normalizeCanonical(records: unknown[], ctx: NormalizeContext): NormalizeResult {
  const out = new EventEmitter(ctx.now ?? Date.now, ctx.maxWarnings);
  for (const record of records) {
    const result = validateEvent(record);
    if (result.ok) out.accept(result.value);
    else out.warn(`invalid canonical event: ${result.errors.map((error) => `${error.path} ${error.message}`).join("; ")}`);
  }
  const normalized = out.result("generic");
  const start = normalized.events.find((event) => event.type === "session.start");
  if (start) normalized.source = start.data.source;
  return normalized;
}

function normalizeHookBatch(records: unknown[], ctx: NormalizeContext): NormalizeResult {
  const events: TraceEvent[] = [];
  const warnings: string[] = [];
  for (const record of records) {
    const result = normalizeHook(record, ctx);
    events.push(...result.events);
    warnings.push(...result.warnings);
  }
  return { source: "hook", events: resequence(events), warnings, sessions: sessionsOf(events) };
}

export function normalizeRecords(records: unknown[], options: NormalizeOptions = {}): NormalizeResult {
  const format = options.format ?? detectFormat(records);
  switch (format) {
    case "canonical":
      return normalizeCanonical(records, options);
    case "claude-code":
      return normalizeClaude(records, options);
    case "opencode":
      return normalizeOpencode(records, options);
    case "hook":
      return normalizeHookBatch(records, options);
    case "generic":
      return normalizeGeneric(records, options);
  }
}

export function normalizeJsonl(text: string, options: NormalizeOptions = {}): NormalizeResult {
  const parsed = parseJsonl(text);
  const result = normalizeRecords(parsed.records, options);
  for (const error of parsed.errors) result.warnings.unshift(`line ${error.line}: ${error.message}`);
  return result;
}
