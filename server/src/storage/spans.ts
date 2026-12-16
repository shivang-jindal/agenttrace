import type { JsonValue, SpanView } from "@agenttrace/shared";
import { all, integer, nullableText, text } from "../db.ts";
import type { Db, Row } from "../db.ts";

function parseJson(value: unknown): JsonValue | null {
  if (typeof value !== "string" || value.length === 0) return null;
  try {
    return JSON.parse(value) as JsonValue;
  } catch {
    return null;
  }
}

function toSpanView(row: Row): SpanView {
  return {
    id: text(row.id),
    sessionId: text(row.session_id),
    toolCallId: nullableText(row.tool_call_id),
    name: text(row.name, "unknown"),
    status: (text(row.status, "running") as SpanView["status"]) ?? "running",
    startedAt: text(row.started_at),
    endedAt: nullableText(row.ended_at),
    durationMs: row.duration_ms === null || row.duration_ms === undefined ? null : integer(row.duration_ms),
    input: parseJson(row.input_json),
    output: nullableText(row.output),
    error: nullableText(row.error),
  };
}

export function listSpans(db: Db, sessionId: string): SpanView[] {
  return all(db, "SELECT * FROM spans WHERE session_id = ? ORDER BY started_at ASC, id ASC", sessionId).map(toSpanView);
}
