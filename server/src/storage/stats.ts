import type { StatsView } from "@agenttrace/shared";
import { all, get, integer, real, text } from "../db.ts";
import type { Db } from "../db.ts";

export function getStats(db: Db): StatsView {
  const totals = get(
    db,
    `SELECT COUNT(*) AS sessions,
            COALESCE(SUM(event_count), 0) AS events,
            COALESCE(SUM(input_tokens + output_tokens + cache_read_tokens + cache_write_tokens), 0) AS tokens,
            COALESCE(SUM(cost_usd), 0) AS cost
       FROM sessions`,
  );
  const sources = all(db, "SELECT source, COUNT(*) AS n FROM sessions GROUP BY source ORDER BY n DESC").map((row) => ({
    source: text(row.source),
    sessions: integer(row.n),
  }));
  const tools = all(db, "SELECT name, COUNT(*) AS n FROM spans GROUP BY name ORDER BY n DESC LIMIT 10").map((row) => ({
    name: text(row.name),
    calls: integer(row.n),
  }));
  return {
    sessions: integer(totals?.sessions),
    events: integer(totals?.events),
    tokens: integer(totals?.tokens),
    costUsd: real(totals?.cost),
    sources,
    tools,
  };
}
