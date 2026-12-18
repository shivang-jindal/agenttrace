import { openDatabase, listSessions } from "@agenttrace/server";
import { SOURCES, SESSION_STATUSES, formatTokens, formatUsd } from "@agenttrace/shared";
import type { Paginated, SessionSummary, Source, SessionStatus } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagNumber, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { CliError } from "../errors.ts";
import { fetchJson, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";
import type { SessionSort } from "@agenttrace/server";

const SORTS: readonly SessionSort[] = ["recent", "oldest", "cost", "events"];

function pad(value: string, width: number): string {
  return value.length >= width ? value.slice(0, width) : value.padEnd(width);
}

export function renderSessionTable(items: SessionSummary[]): string {
  if (items.length === 0) return "No sessions found.";
  const header = [
    pad("ID", 29),
    pad("STARTED", 20),
    pad("SOURCE", 12),
    pad("STATUS", 9),
    pad("EVENTS", 6),
    pad("TOKENS", 8),
    pad("COST", 9),
    "TITLE",
  ].join("  ");
  const rows = items.map((session) =>
    [
      pad(session.id, 29),
      pad(session.startedAt.replace("T", " ").replace(".000Z", "Z"), 20),
      pad(session.source, 12),
      pad(session.status, 9),
      pad(String(session.eventCount), 6),
      pad(formatTokens(session.tokens.total), 8),
      pad(formatUsd(session.costUsd), 9),
      session.title,
    ].join("  "),
  );
  return [header, "-".repeat(header.length), ...rows].join("\n");
}

export async function runList(flags: Flags, io: CliIo): Promise<number> {
  const source = flagString(flags, "source");
  if (source && !(SOURCES as readonly string[]).includes(source)) {
    throw new CliError(`--source must be one of ${SOURCES.join(", ")}`);
  }
  const status = flagString(flags, "status");
  if (status && !(SESSION_STATUSES as readonly string[]).includes(status)) {
    throw new CliError(`--status must be one of ${SESSION_STATUSES.join(", ")}`);
  }
  const sort = (flagString(flags, "sort") ?? "recent") as SessionSort;
  if (!SORTS.includes(sort)) throw new CliError(`--sort must be one of ${SORTS.join(", ")}`);
  const q = flagString(flags, "q");
  const limit = flagNumber(flags, "limit", 20);
  const offset = flagNumber(flags, "offset", 0);

  const server = flagString(flags, "server");
  if (server) {
    const url = joinUrl(server, "/api/sessions");
    url.searchParams.set("sort", sort);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("offset", String(offset));
    if (q) url.searchParams.set("q", q);
    if (source) url.searchParams.set("source", source);
    if (status) url.searchParams.set("status", status);
    const page = await fetchJson<Paginated<SessionSummary>>(url);
    io.stdout(flagBool(flags, "json") ? JSON.stringify(page, null, 2) : renderSessionTable(page.items));
    return 0;
  }

  const db = openDatabase(resolveDbPath(flags));
  try {
    const page = listSessions(db, {
      q,
      source: source as Source | undefined,
      status: status as SessionStatus | undefined,
      sort,
      limit,
      offset,
    });
    io.stdout(flagBool(flags, "json") ? JSON.stringify(page, null, 2) : renderSessionTable(page.items));
    return 0;
  } finally {
    db.close();
  }
}
