import { getStats, openDatabase } from "@agenttrace/server";
import { formatUsd } from "@agenttrace/shared";
import type { StatsView } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import { fetchJson, joinUrl } from "../http.ts";
import type { CliIo } from "../io.ts";

function renderStats(stats: StatsView): string {
  return [
    `Sessions      ${stats.sessions}`,
    `Events        ${stats.events}`,
    `Tokens        ${stats.tokens}`,
    `Cost estimate ${formatUsd(stats.costUsd)}`,
    `Sources       ${stats.sources.map((entry) => `${entry.source} (${entry.sessions})`).join(", ") || "–"}`,
    `Top tools     ${stats.tools.map((entry) => `${entry.name} (${entry.calls})`).join(", ") || "–"}`,
  ].join("\n");
}

export async function runStats(flags: Flags, io: CliIo): Promise<number> {
  const server = flagString(flags, "server");
  if (server) {
    const stats = await fetchJson<StatsView>(joinUrl(server, "/api/stats"));
    io.stdout(flagBool(flags, "json") ? JSON.stringify(stats, null, 2) : renderStats(stats));
    return 0;
  }

  const db = openDatabase(resolveDbPath(flags));
  try {
    const stats = getStats(db);
    io.stdout(flagBool(flags, "json") ? JSON.stringify(stats, null, 2) : renderStats(stats));
    return 0;
  } finally {
    db.close();
  }
}
