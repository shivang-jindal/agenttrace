import { newId } from "./ids.ts";
import type { JsonObject, JsonValue } from "./json.ts";
import { ValidationError, s } from "./schema.ts";
import type { Schema, ValidationResult } from "./schema.ts";

/** Bump when the canonical event envelope changes shape. */
export const SCHEMA_VERSION = 1 as const;

export const EVENT_TYPES = [
  "session.start",
  "session.end",
  "prompt",
  "tool.call",
  "tool.result",
  "file.edit",
  "token.usage",
  "error",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const ACTORS = ["user", "assistant", "system", "tool"] as const;
export type Actor = (typeof ACTORS)[number];

export const SOURCES = ["opencode", "claude-code", "codex", "generic", "hook"] as const;
export type Source = (typeof SOURCES)[number];

export const SESSION_STATUSES = ["active", "completed", "error"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export interface SessionStartData {
  source: Source;
  cwd?: string;
  title?: string;
  model?: string;
  agent?: string;
}

export interface SessionEndData {
  reason?: string;
  durationMs?: number;
}

export interface PromptData {
  text: string;
  role: "user" | "assistant" | "system";
}

export interface ToolCallData {
  toolCallId: string;
  name: string;
  input?: JsonValue;
}

export interface ToolResultData {
  toolCallId: string;
  name: string;
  status: "ok" | "error";
  output?: string;
  error?: string;
  durationMs?: number;
}

export interface FileEditData {
  path: string;
  change: "add" | "modify" | "delete";
  patch?: string;
  additions: number;
  deletions: number;
}

export interface TokenUsageData {
  model?: string;
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  reasoning?: number;
  costUsd?: number;
}

export interface ErrorData {
  message: string;
  code?: string;
  stack?: string;
}

export interface EventDataMap {
  "session.start": SessionStartData;
  "session.end": SessionEndData;
  prompt: PromptData;
  "tool.call": ToolCallData;
  "tool.result": ToolResultData;
  "file.edit": FileEditData;
  "token.usage": TokenUsageData;
  error: ErrorData;
}

export type EventData = EventDataMap[EventType];

export interface EventMeta {
  [key: string]: JsonValue;
}

export type EventOf<K extends EventType> = {
  id: string;
  schemaVersion: typeof SCHEMA_VERSION;
  sessionId: string;
  seq: number;
  ts: string;
  type: K;
  actor: Actor;
  data: EventDataMap[K];
  meta?: EventMeta;
};

export type TraceEvent = { [K in EventType]: EventOf<K> }[EventType];

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  "session.start": "Session start",
  "session.end": "Session end",
  prompt: "Prompt",
  "tool.call": "Tool call",
  "tool.result": "Tool result",
  "file.edit": "File edit",
  "token.usage": "Token usage",
  error: "Error",
};

const dataSchemas: { [K in EventType]: Schema<EventDataMap[K]> } = {
  "session.start": s.object({
    source: s.enum(SOURCES),
    cwd: s.string().optional(),
    title: s.string().optional(),
    model: s.string().optional(),
    agent: s.string().optional(),
  }),
  "session.end": s.object({
    reason: s.string().optional(),
    durationMs: s.number({ min: 0 }).optional(),
  }),
  prompt: s.object({
    text: s.string(),
    role: s.enum(["user", "assistant", "system"] as const),
  }),
  "tool.call": s.object({
    toolCallId: s.string({ minLength: 1 }),
    name: s.string({ minLength: 1 }),
    input: s.json().optional(),
  }),
  "tool.result": s.object({
    toolCallId: s.string({ minLength: 1 }),
    name: s.string({ minLength: 1 }),
    status: s.enum(["ok", "error"] as const),
    output: s.string().optional(),
    error: s.string().optional(),
    durationMs: s.number({ min: 0 }).optional(),
  }),
  "file.edit": s.object({
    path: s.string({ minLength: 1 }),
    change: s.enum(["add", "modify", "delete"] as const),
    patch: s.string().optional(),
    additions: s.number({ integer: true, min: 0 }).default(0),
    deletions: s.number({ integer: true, min: 0 }).default(0),
  }),
  "token.usage": s.object({
    model: s.string().optional(),
    input: s.number({ integer: true, min: 0 }),
    output: s.number({ integer: true, min: 0 }),
    cacheRead: s.number({ integer: true, min: 0 }).optional(),
    cacheWrite: s.number({ integer: true, min: 0 }).optional(),
    reasoning: s.number({ integer: true, min: 0 }).optional(),
    costUsd: s.number({ min: 0 }).optional(),
  }),
  error: s.object({
    message: s.string({ minLength: 1 }),
    code: s.string().optional(),
    stack: s.string().optional(),
  }),
};

export const EVENT_DATA_SCHEMAS: Readonly<{ [K in EventType]: Schema<EventDataMap[K]> }> = dataSchemas;

const envelopeSchema = s.object({
  id: s.string({ minLength: 1 }),
  schemaVersion: s.literal(SCHEMA_VERSION),
  sessionId: s.string({ minLength: 1 }),
  seq: s.number({ integer: true, min: 0 }),
  ts: s.isoDate(),
  type: s.enum(EVENT_TYPES),
  actor: s.enum(ACTORS),
  data: s.unknown(),
  meta: s.record(s.json()).optional(),
});

export function isEventType(value: unknown): value is EventType {
  return typeof value === "string" && (EVENT_TYPES as readonly string[]).includes(value);
}

export function validateEvent(input: unknown): ValidationResult<TraceEvent> {
  const base = envelopeSchema.validate(input);
  if (!base.ok) return base;
  const type = base.value.type;
  const data = dataSchemas[type].validate(base.value.data, "$.data");
  if (!data.ok) return data;
  return { ok: true, value: { ...base.value, data: data.value } as TraceEvent };
}

export function parseEvent(input: unknown): TraceEvent {
  const result = validateEvent(input);
  if (!result.ok) throw new ValidationError("Invalid trace event", result.errors);
  return result.value;
}

export function looksLikeEvent(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && "schemaVersion" in value && "type" in value;
}

function defaultActor(type: EventType): Actor {
  switch (type) {
    case "session.start":
    case "session.end":
    case "error":
      return "system";
    case "prompt":
      return "user";
    case "tool.call":
    case "file.edit":
    case "token.usage":
      return "assistant";
    case "tool.result":
      return "tool";
  }
}

export interface CreateEventInput<K extends EventType> {
  sessionId: string;
  type: K;
  data: EventDataMap[K];
  actor?: Actor;
  ts?: string;
  seq?: number;
  id?: string;
  meta?: EventMeta;
}

export function createEvent<K extends EventType>(input: CreateEventInput<K>): EventOf<K> {
  const event: EventOf<K> = {
    id: input.id ?? newId("evt"),
    schemaVersion: SCHEMA_VERSION,
    sessionId: input.sessionId,
    seq: input.seq ?? 0,
    ts: input.ts ?? new Date().toISOString(),
    type: input.type,
    actor: input.actor ?? defaultActor(input.type),
    data: input.data,
  };
  if (input.meta) event.meta = input.meta;
  return event;
}

/** One-line human summary used by the UI, CLI and Markdown export. */
export function summarizeEvent(event: TraceEvent): string {
  switch (event.type) {
    case "session.start":
      return `session started (${event.data.source})${event.data.cwd ? ` in ${event.data.cwd}` : ""}`;
    case "session.end":
      return `session ended${event.data.reason ? `: ${event.data.reason}` : ""}`;
    case "prompt":
      return `${event.data.role}: ${event.data.text.replace(/\s+/g, " ").slice(0, 120)}`;
    case "tool.call":
      return `tool ${event.data.name} called (${event.data.toolCallId})`;
    case "tool.result":
      return `tool ${event.data.name} ${event.data.status}${event.data.durationMs !== undefined ? ` in ${event.data.durationMs}ms` : ""}`;
    case "file.edit":
      return `${event.data.change} ${event.data.path} (+${event.data.additions}/-${event.data.deletions})`;
    case "token.usage":
      return `${event.data.input} in / ${event.data.output} out${event.data.model ? ` (${event.data.model})` : ""}`;
    case "error":
      return `error: ${event.data.message}`;
  }
}

export function isFileEditTool(name: string): boolean {
  return /^(edit|write|multiedit|notebookedit|patch|apply_patch|str_replace_editor)$/i.test(name);
}
