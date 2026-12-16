import { getStats, openDatabase } from "@agenttrace/server";
import { formatUsd } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool } from "../args.ts";
import { resolveDbPath } from "../config.ts";
import type { CliIo } from "../io.ts";

export function runStats(flags: Flags, io: CliIo): number {
  const db = openDatabase(resolveDbPath(flags));
  try {
    const stats = getStats(db);
    if (flagBool(flags, "json")) {
      io.stdout(JSON.stringify(stats, null, 2));
      return 0;
    }
    const lines = [
      `Sessions      ${stats.sessions}`,
      `Events        ${stats.events}`,
      `Tokens        ${stats.tokens}`,
      `Cost estimate ${formatUsd(stats.costUsd)}`,
      `Sources       ${stats.sources.map((entry) => `${entry.source} (${entry.sessions})`).join(", ") || "–"}`,
      `Top tools     ${stats.tools.map((entry) => `${entry.name} (${entry.calls})`).join(", ") || "–"}`,
    ];
    io.stdout(lines.join("\n"));
    return 0;
  } finally {
    db.close();
  }
}
