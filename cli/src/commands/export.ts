import { writeFile } from "node:fs/promises";
import { buildExportBundle, openDatabase } from "@agenttrace/server";
import { renderSessionHtml, renderSessionJson, renderSessionMarkdown } from "@agenttrace/shared";
import type { ShareOptions } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { encryptText } from "../crypto.ts";
import { CliError } from "../errors.ts";
import { fetchText, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";
import { requirePassphrase } from "../passphrase.ts";

export type ExportFormat = "json" | "markdown" | "html";

export interface ExportOptions {
  sessionId: string;
  dbPath: string;
  format: ExportFormat;
  server?: string;
  /** Trim what the HTML export shows. Content is already redacted at ingest. */
  share?: ShareOptions;
}

export async function exportSessionContent(options: ExportOptions): Promise<string> {
  if (options.server) {
    const url = joinUrl(options.server, `/api/sessions/${encodeURIComponent(options.sessionId)}/export`);
    url.searchParams.set("format", options.format);
    if (options.format === "html" && options.share) {
      const { includePrompts, includeToolDetails, includePatches } = options.share;
      if (includePrompts !== undefined) url.searchParams.set("prompts", String(includePrompts));
      if (includeToolDetails !== undefined) url.searchParams.set("toolDetails", String(includeToolDetails));
      if (includePatches !== undefined) url.searchParams.set("patches", String(includePatches));
    }
    return fetchText(url);
  }
  const db = openDatabase(options.dbPath);
  try {
    const bundle = buildExportBundle(db, options.sessionId);
    if (!bundle) throw new CliError(`session ${options.sessionId} was not found in ${options.dbPath}`);
    if (options.format === "json") return renderSessionJson(bundle);
    if (options.format === "markdown") return renderSessionMarkdown(bundle);
    return renderSessionHtml(bundle, options.share);
  } finally {
    db.close();
  }
}

function parseFormat(raw: string | undefined): ExportFormat {
  if (raw === undefined) return "markdown";
  if (raw === "json" || raw === "markdown" || raw === "html") return raw;
  throw new CliError("--format must be json, markdown or html");
}

export async function runExport(positionals: string[], flags: Flags, io: CliIo): Promise<number> {
  const sessionId = positionals[0];
  if (!sessionId) {
    throw new CliError(
      "usage: agenttrace export <session-id> [--format json|markdown|html] [--out file] [--encrypt] [--db path] [--server url] [--no-prompts] [--no-tool-details] [--no-patches]",
    );
  }
  const out = flagString(flags, "out");
  const encrypt = flagBool(flags, "encrypt");
  if (encrypt && !out) throw new CliError("--encrypt needs --out <file>: an encrypted export has nowhere else to go");
  const content = await exportSessionContent({
    sessionId,
    dbPath: resolveDbPath(flags),
    format: parseFormat(flagString(flags, "format")),
    server: flagString(flags, "server"),
    share: {
      includePrompts: flags["no-prompts"] !== true,
      includeToolDetails: flags["no-tool-details"] !== true,
      includePatches: flags["no-patches"] !== true,
    },
  });
  if (out) {
    if (encrypt) {
      await writeFile(out, encryptText(content, requirePassphrase()));
      io.stdout(`wrote ${out} (encrypted)`);
    } else {
      await writeFile(out, content, "utf8");
      io.stdout(`wrote ${out}`);
    }
  } else {
    io.stdout(content);
  }
  return 0;
}
