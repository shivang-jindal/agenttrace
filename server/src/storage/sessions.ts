import type { Paginated, SessionStatus, SessionSummary, Source, TokenTotals } from "@agenttrace/shared";
import { escapeLike, all, get, integer, nullableText, real, run, text } from "../db.ts";
import type { Db, Row, SqlValue } from "../db.ts";

export type SessionSort = "recent" | "oldest" | "cost" | "events";

export interface ListSessionsFilter {
  q?: string;
  source?: Source;
  status?: SessionStatus;
  from?: string;
  to?: string;
  sort: SessionSort;
  limit: number;
  offset: number;
}

const SORT_SQL: Record<SessionSort, string> = {
  recent: "started_at DESC, id DESC",
  oldest: "started_at ASC, id ASC",
  cost: "cost_usd DESC, started_at DESC",
  events: "event_count DESC, started_at DESC",
};

export function tokensOf(row: Row): TokenTotals {
  const input = integer(row.input_tokens);
  const output = integer(row.output_tokens);
  const cacheRead = integer(row.cache_read_tokens);
  const cacheWrite = integer(row.cache_write_tokens);
  const reasoning = integer(row.reasoning_tokens);
  return {
    input,
    output,
    cacheRead,
    cacheWrite,
    reasoning,
    // Reasoning is a subset of output, so it is not added again.
    total: input + output + cacheRead + cacheWrite,
  };
}

export function toSessionSummary(row: Row): SessionSummary {
  return {
    id: text(row.id),
    title: text(row.title, "Untitled session"),
    source: text(row.source, "generic") as Source,
    model: nullableText(row.model),
    cwd: nullableText(row.cwd),
    status: text(row.status, "active") as SessionStatus,
    startedAt: text(row.started_at),
    endedAt: nullableText(row.ended_at),
    updatedAt: text(row.updated_at),
    eventCount: integer(row.event_count),
    tokens: tokensOf(row),
    costUsd: real(row.cost_usd),
    redactionCount: integer(row.redaction_count),
    fileCount: integer(row.file_count),
    toolCallCount: integer(row.tool_call_count),
  };
}

export function getSessionRow(db: Db, id: string): Row | undefined {
  return get(db, "SELECT * FROM sessions WHERE id = ?", id);
}

export function getSession(db: Db, id: string): SessionSummary | null {
  const row = getSessionRow(db, id);
  return row ? toSessionSummary(row) : null;
}

export function listSessions(db: Db, filter: ListSessionsFilter): Paginated<SessionSummary> {
  const where: string[] = [];
  const params: SqlValue[] = [];

  if (filter.q) {
    const like = `%${escapeLike(filter.q)}%`;
    where.push("(title LIKE ? ESCAPE '\\' OR cwd LIKE ? ESCAPE '\\' OR model LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  if (filter.source) {
    where.push("source = ?");
    params.push(filter.source);
  }
  if (filter.status) {
    where.push("status = ?");
    params.push(filter.status);
  }
  if (filter.from) {
    where.push("started_at >= ?");
    params.push(filter.from);
  }
  if (filter.to) {
    where.push("started_at <= ?");
    params.push(filter.to);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const total = integer(get(db, `SELECT COUNT(*) AS n FROM sessions ${whereSql}`, ...params)?.n);
  const rows = all(
    db,
    `SELECT * FROM sessions ${whereSql} ORDER BY ${SORT_SQL[filter.sort]} LIMIT ? OFFSET ?`,
    ...params,
    filter.limit,
    filter.offset,
  );
  const items = rows.map(toSessionSummary);
  return {
    items,
    total,
    limit: filter.limit,
    offset: filter.offset,
    nextOffset: filter.offset + items.length < total ? filter.offset + items.length : null,
  };
}

export function deleteSession(db: Db, id: string): boolean {
  return run(db, "DELETE FROM sessions WHERE id = ?", id).changes > 0;
}
