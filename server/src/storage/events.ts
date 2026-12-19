import { parseRedactionHits } from "@agenttrace/shared";
import type { EventType, EventView, Paginated } from "@agenttrace/shared";
import { escapeLike, all, get, integer, text } from "../db.ts";
import type { Db, SqlValue } from "../db.ts";

export interface ListEventsFilter {
  type?: EventType;
  actor?: string;
  q?: string;
  /** Only events with a sequence number greater than this. */
  after?: number;
  limit: number;
  offset: number;
}

export function toEventView(row: Record<string, unknown>): EventView {
  const data = JSON.parse(text(row.data_json, "{}")) as unknown;
  const meta = row.meta_json === null || row.meta_json === undefined ? undefined : (JSON.parse(text(row.meta_json)) as unknown);
  const redactionRules = parseRedactionHits(row.redaction_json);
  return {
    id: text(row.id),
    schemaVersion: 1,
    sessionId: text(row.session_id),
    seq: integer(row.seq),
    ts: text(row.ts),
    type: text(row.type) as EventType,
    actor: text(row.actor) as EventView["actor"],
    data,
    ...(meta === undefined ? {} : { meta }),
    redactionCount: integer(row.redaction_count),
    ...(redactionRules.length > 0 ? { redactionRules } : {}),
  } as EventView;
}

export function listEvents(db: Db, sessionId: string, filter: ListEventsFilter): Paginated<EventView> {
  const where = ["session_id = ?"];
  const params: SqlValue[] = [sessionId];
  if (filter.type) {
    where.push("type = ?");
    params.push(filter.type);
  }
  if (filter.actor) {
    where.push("actor = ?");
    params.push(filter.actor);
  }
  if (filter.q) {
    const like = `%${escapeLike(filter.q)}%`;
    where.push("(data_json LIKE ? ESCAPE '\\' OR COALESCE(meta_json, '') LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }
  if (filter.after !== undefined) {
    where.push("seq > ?");
    params.push(filter.after);
  }
  const whereSql = `WHERE ${where.join(" AND ")}`;
  const total = integer(get(db, `SELECT COUNT(*) AS n FROM events ${whereSql}`, ...params)?.n);
  const rows = all(
    db,
    `SELECT * FROM events ${whereSql} ORDER BY seq ASC LIMIT ? OFFSET ?`,
    ...params,
    filter.limit,
    filter.offset,
  );
  const items = rows.map(toEventView);
  return {
    items,
    total,
    limit: filter.limit,
    offset: filter.offset,
    nextOffset: filter.offset + items.length < total ? filter.offset + items.length : null,
  };
}

export function allEvents(db: Db, sessionId: string): EventView[] {
  return all(db, "SELECT * FROM events WHERE session_id = ? ORDER BY seq ASC", sessionId).map(toEventView);
}

export function getEvent(db: Db, id: string): EventView | null {
  const row = get(db, "SELECT * FROM events WHERE id = ?", id);
  return row ? toEventView(row) : null;
}
