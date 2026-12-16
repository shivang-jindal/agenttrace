import type { EventType, Paginated, SearchHit } from "@agenttrace/shared";
import { escapeLike, all, get, integer, text } from "../db.ts";
import type { Db, SqlValue } from "../db.ts";

const MATCH_SQL = `(
  e.data_json LIKE ? ESCAPE '\\' OR
  COALESCE(e.meta_json, '') LIKE ? ESCAPE '\\' OR
  s.title LIKE ? ESCAPE '\\' OR
  COALESCE(s.cwd, '') LIKE ? ESCAPE '\\'
)`;

function collectStrings(value: unknown, out: string[], depth = 0): void {
  if (out.length > 300 || depth > 10) return;
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, depth + 1);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out, depth + 1);
  }
}

export function makeSnippet(dataJson: string, query: string, max = 180): string {
  let body = dataJson;
  try {
    const parts: string[] = [];
    collectStrings(JSON.parse(dataJson), parts);
    body = parts.join(" ");
  } catch {
    // Not JSON: fall back to the raw text.
  }
  const flat = body.replace(/\s+/g, " ").trim();
  const index = flat.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
  const start = Math.max(0, index - 50);
  const end = Math.min(flat.length, index + query.length + (max - 60));
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}

export function searchEvents(db: Db, query: string, limit: number, offset: number): Paginated<SearchHit> {
  const like = `%${escapeLike(query)}%`;
  const params: SqlValue[] = [like, like, like, like];
  const total = integer(
    get(
      db,
      `SELECT COUNT(*) AS n FROM events e JOIN sessions s ON s.id = e.session_id WHERE ${MATCH_SQL}`,
      ...params,
    )?.n,
  );
  const rows = all(
    db,
    `SELECT e.id, e.session_id, e.type, e.ts, e.data_json, s.title
       FROM events e JOIN sessions s ON s.id = e.session_id
      WHERE ${MATCH_SQL}
      ORDER BY e.ts DESC, e.seq DESC
      LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  );
  const items: SearchHit[] = rows.map((row) => ({
    eventId: text(row.id),
    sessionId: text(row.session_id),
    sessionTitle: text(row.title),
    type: text(row.type) as EventType,
    ts: text(row.ts),
    snippet: makeSnippet(text(row.data_json, "{}"), query),
  }));
  return {
    items,
    total,
    limit,
    offset,
    nextOffset: offset + items.length < total ? offset + items.length : null,
  };
}
