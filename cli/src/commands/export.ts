import { writeFile } from "node:fs/promises";
import { buildExportBundle, openDatabase } from "@agenttrace/server";
import { renderSessionJson, renderSessionMarkdown } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { CliError } from "../errors.ts";
import { fetchText, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";

export interface ExportOptions {
  sessionId: string;
  dbPath: string;
  format: "json" | "markdown";
  server?: string;
}

export async function exportSessionContent(options: ExportOptions): Promise<string> {
  if (options.server) {
    const url = joinUrl(options.server, `/api/sessions/${encodeURIComponent(options.sessionId)}/export`);
    url.searchParams.set("format", options.format);
    return fetchText(url);
  }
  const db = openDatabase(options.dbPath);
  try {
    const bundle = buildExportBundle(db, options.sessionId);
    if (!bundle) throw new CliError(`session ${options.sessionId} was not found in ${options.dbPath}`);
    return options.format === "json" ? renderSessionJson(bundle) : renderSessionMarkdown(bundle);
  } finally {
    db.close();
  }
}

export async function runExport(positionals: string[], flags: Flags, io: CliIo): Promise<number> {
  const sessionId = positionals[0];
  if (!sessionId) {
    throw new CliError("usage: agenttrace export <session-id> [--format json|markdown] [--out file] [--db path] [--server url]");
  }
  const rawFormat = flagString(flags, "format") ?? "markdown";
  if (rawFormat !== "json" && rawFormat !== "markdown") {
    throw new CliError("--format must be json or markdown");
  }
  const content = await exportSessionContent({
    sessionId,
    dbPath: resolveDbPath(flags),
    format: rawFormat,
    server: flagString(flags, "server"),
  });
  const out = flagString(flags, "out");
  if (out) {
    await writeFile(out, content, "utf8");
    io.stdout(`wrote ${out}`);
  } else {
    io.stdout(content);
  }
  return 0;
}
