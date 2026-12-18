import { mergeRedactionHits, parseRedactionHits } from "@agenttrace/shared";
import type { Aggregates, EventType, RedactionHit, ToolStat } from "@agenttrace/shared";
import { all, get, integer, real } from "../db.ts";
import type { Db } from "../db.ts";
import { getSession, tokensOf } from "./sessions.ts";

export function getAggregates(db: Db, sessionId: string): Aggregates | null {
  const session = getSession(db, sessionId);
  if (!session) return null;

  const eventCounts: Partial<Record<EventType, number>> = {};
  for (const row of all(db, "SELECT type, COUNT(*) AS n FROM events WHERE session_id = ? GROUP BY type", sessionId)) {
    eventCounts[String(row.type) as EventType] = integer(row.n);
  }

  const tools: ToolStat[] = all(
    db,
    `SELECT name,
            COUNT(*) AS calls,
            COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS errors,
            COALESCE(SUM(duration_ms), 0) AS total_ms,
            COALESCE(AVG(duration_ms), 0) AS avg_ms,
            COALESCE(MAX(duration_ms), 0) AS max_ms
       FROM spans
      WHERE session_id = ?
      GROUP BY name
      ORDER BY calls DESC, name ASC`,
    sessionId,
  ).map((row) => ({
    name: String(row.name),
    calls: integer(row.calls),
    errors: integer(row.errors),
    totalMs: integer(row.total_ms),
    avgMs: Math.round(real(row.avg_ms)),
    maxMs: integer(row.max_ms),
  }));

  const fileRow = get(
    db,
    `SELECT COUNT(*) AS changes,
            COUNT(DISTINCT path) AS files,
            COALESCE(SUM(additions), 0) AS additions,
            COALESCE(SUM(deletions), 0) AS deletions
       FROM file_changes WHERE session_id = ?`,
    sessionId,
  );

  const timeRow = get(db, "SELECT MIN(ts) AS first, MAX(ts) AS last FROM events WHERE session_id = ?", sessionId);
  const firstEventAt = timeRow?.first ? String(timeRow.first) : null;
  const lastEventAt = timeRow?.last ? String(timeRow.last) : null;
  let durationMs: number | null = null;
  if (session.startedAt && session.endedAt) {
    durationMs = Math.max(0, Date.parse(session.endedAt) - Date.parse(session.startedAt));
  } else if (firstEventAt && lastEventAt) {
    durationMs = Math.max(0, Date.parse(lastEventAt) - Date.parse(firstEventAt));
  }

  let redactions: RedactionHit[] = [];
  for (const row of all(db, "SELECT redaction_json FROM events WHERE session_id = ? AND redaction_json IS NOT NULL", sessionId)) {
    redactions = mergeRedactionHits(redactions, parseRedactionHits(row.redaction_json));
  }

  return {
    sessionId,
    tokens: tokensOf({
      input_tokens: session.tokens.input,
      output_tokens: session.tokens.output,
      cache_read_tokens: session.tokens.cacheRead,
      cache_write_tokens: session.tokens.cacheWrite,
      reasoning_tokens: session.tokens.reasoning,
    }),
    costUsd: session.costUsd,
    eventCounts,
    tools,
    files: {
      changes: integer(fileRow?.changes),
      files: integer(fileRow?.files),
      additions: integer(fileRow?.additions),
      deletions: integer(fileRow?.deletions),
    },
    redactions,
    durationMs,
    firstEventAt,
    lastEventAt,
  };
}
