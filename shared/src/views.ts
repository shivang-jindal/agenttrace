import type { EventType, Source, SessionStatus, TraceEvent } from "./events.ts";
import type { JsonValue } from "./json.ts";
import type { RedactionHit } from "./redaction.ts";

export interface TokenTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  total: number;
}

export interface SessionSummary {
  id: string;
  title: string;
  source: Source;
  model: string | null;
  cwd: string | null;
  status: SessionStatus;
  startedAt: string;
  endedAt: string | null;
  updatedAt: string;
  eventCount: number;
  tokens: TokenTotals;
  costUsd: number;
  redactionCount: number;
  fileCount: number;
  toolCallCount: number;
}

export type EventView = TraceEvent & { redactionCount: number; redactionRules?: RedactionHit[] };

export interface ToolStat {
  name: string;
  calls: number;
  errors: number;
  totalMs: number;
  avgMs: number;
  maxMs: number;
}

export interface FileTotals {
  changes: number;
  files: number;
  additions: number;
  deletions: number;
}

export interface Aggregates {
  sessionId: string;
  tokens: TokenTotals;
  costUsd: number;
  eventCounts: Partial<Record<EventType, number>>;
  tools: ToolStat[];
  files: FileTotals;
  /** Per-rule redaction totals for this session, highest count first. */
  redactions: RedactionHit[];
  durationMs: number | null;
  firstEventAt: string | null;
  lastEventAt: string | null;
}

export interface SpanView {
  id: string;
  sessionId: string;
  toolCallId: string | null;
  name: string;
  status: "running" | "ok" | "error";
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  input: JsonValue | null;
  output: string | null;
  error: string | null;
}

export interface FileChangeView {
  id: string;
  sessionId: string;
  eventId: string;
  path: string;
  change: "add" | "modify" | "delete";
  additions: number;
  deletions: number;
  patch: string | null;
  ts: string;
}

export interface SearchHit {
  eventId: string;
  sessionId: string;
  sessionTitle: string;
  type: EventType;
  ts: string;
  snippet: string;
}

export interface StatsView {
  sessions: number;
  events: number;
  tokens: number;
  costUsd: number;
  sources: Array<{ source: string; sessions: number }>;
  tools: Array<{ name: string; calls: number }>;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  nextOffset: number | null;
}

export interface SessionDetail {
  session: SessionSummary;
  aggregates: Aggregates;
}

export interface ExportBundle {
  schemaVersion: number;
  exportedAt: string;
  session: SessionSummary;
  aggregates: Aggregates;
  events: EventView[];
  files: FileChangeView[];
}

export interface IngestResult {
  ingested: number;
  skipped: number;
  sessions: string[];
  redactions: number;
  /** Per-rule redaction totals across the ingested events. */
  redactionRules: RedactionHit[];
  warnings: string[];
}
