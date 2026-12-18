import { writeFile } from "node:fs/promises";
import { buildComparisonInput, openDatabase } from "@agenttrace/server";
import { compareSessions, renderComparisonJson, renderComparisonMarkdown } from "@agenttrace/shared";
import type { SessionComparison } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { CliError } from "../errors.ts";
import { fetchJson, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";

export interface CompareOptions {
  a: string;
  b: string;
  dbPath: string;
  server?: string;
}

/** Compare two sessions from the local database or a running server. */
export async function compareSessionContent(options: CompareOptions): Promise<SessionComparison> {
  if (options.server) {
    const url = joinUrl(
      options.server,
      `/api/sessions/${encodeURIComponent(options.a)}/compare/${encodeURIComponent(options.b)}`,
    );
    return fetchJson<SessionComparison>(url);
  }

  const db = openDatabase(options.dbPath);
  try {
    const left = buildComparisonInput(db, options.a);
    if (!left) throw new CliError(`session ${options.a} was not found in ${options.dbPath}`);
    const right = buildComparisonInput(db, options.b);
    if (!right) throw new CliError(`session ${options.b} was not found in ${options.dbPath}`);
    return compareSessions(left, right);
  } finally {
    db.close();
  }
}

export async function runDiff(positionals: string[], flags: Flags, io: CliIo): Promise<number> {
  const [a, b] = positionals;
  if (!a || !b) {
    throw new CliError("usage: agenttrace diff <session-a> <session-b> [--json] [--out file] [--db path] [--server url]");
  }
  const comparison = await compareSessionContent({
    a,
    b,
    dbPath: resolveDbPath(flags),
    server: flagString(flags, "server"),
  });
  const content = flagBool(flags, "json")
    ? renderComparisonJson(comparison)
    : renderComparisonMarkdown(comparison);
  const out = flagString(flags, "out");
  if (out) {
    await writeFile(out, content, "utf8");
    io.stdout(`wrote ${out}`);
  } else {
    io.stdout(content);
  }
  return 0;
}
