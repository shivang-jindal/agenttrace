import { getSession, listEvents, openDatabase } from "@agenttrace/server";
import { summarizeEvent } from "@agenttrace/shared";
import type { EventView, Paginated } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagNumber, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { CliError } from "../errors.ts";
import { fetchJson, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";

const PAGE_SIZE = 200;

export interface TailOptions {
  sessionId: string;
  dbPath: string;
  server?: string;
  /** Only show events with a sequence number greater than this. */
  after?: number;
  /** Poll interval in milliseconds. Defaults to 1000. */
  intervalMs?: number;
  /** Print the current page and exit instead of following. */
  once?: boolean;
  /** Print each event as one JSON object per line. */
  json?: boolean;
}

/** One-line rendering used by the text tail. */
export function formatTailEvent(event: EventView): string {
  const time = event.ts.length >= 19 ? event.ts.slice(11, 19) : event.ts;
  return `#${event.seq}  ${time}  ${event.type.padEnd(12)} ${event.actor.padEnd(9)} ${summarizeEvent(event)}`;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function follow(
  options: TailOptions,
  io: CliIo,
  sleep: (ms: number) => Promise<void>,
  fetchPage: (after: number) => Promise<Paginated<EventView>>,
): Promise<number> {
  const interval = options.intervalMs ?? 1000;
  let cursor = options.after ?? 0;

  for (;;) {
    const page = await fetchPage(cursor);
    let ended = false;
    for (const event of page.items) {
      if (event.seq > cursor) cursor = event.seq;
      io.stdout(options.json ? JSON.stringify(event) : formatTailEvent(event));
      if (event.type === "session.end") ended = true;
    }
    if (options.once || ended) return 0;
    await sleep(interval);
  }
}

/**
 * Follow one session: poll newer events, print them, stop at `session.end`,
 * `--once`, or when the process is killed. Exits 0 on the normal stop paths.
 */
export async function tailSession(
  options: TailOptions,
  io: CliIo,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<number> {
  const server = options.server;
  if (server) {
    return follow(options, io, sleep, async (after) => {
      const url = joinUrl(server, `/api/sessions/${encodeURIComponent(options.sessionId)}/events`);
      url.searchParams.set("limit", String(PAGE_SIZE));
      if (after > 0) url.searchParams.set("after", String(after));
      return fetchJson<Paginated<EventView>>(url);
    });
  }

  const db = openDatabase(options.dbPath);
  try {
    if (!getSession(db, options.sessionId)) {
      throw new CliError(`session ${options.sessionId} was not found in ${options.dbPath}`);
    }
    return await follow(options, io, sleep, async (after) =>
      listEvents(db, options.sessionId, {
        after: after > 0 ? after : undefined,
        limit: PAGE_SIZE,
        offset: 0,
      }),
    );
  } finally {
    db.close();
  }
}

export async function runTail(positionals: string[], flags: Flags, io: CliIo): Promise<number> {
  const sessionId = positionals[0];
  if (!sessionId) {
    throw new CliError(
      "usage: agenttrace tail <session-id> [--after seq] [--interval ms] [--once] [--json] [--db path] [--server url]",
    );
  }
  const after = flagNumber(flags, "after", 0);
  if (!Number.isInteger(after) || after < 0) throw new CliError("--after must be a non-negative integer");
  const interval = flagNumber(flags, "interval", 1000);
  if (!Number.isFinite(interval) || interval < 1) throw new CliError("--interval must be a positive number of milliseconds");

  return tailSession(
    {
      sessionId,
      dbPath: resolveDbPath(flags),
      server: flagString(flags, "server"),
      after,
      intervalMs: interval,
      once: flagBool(flags, "once"),
      json: flagBool(flags, "json"),
    },
    io,
  );
}
