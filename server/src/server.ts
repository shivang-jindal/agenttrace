import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parsePricingRules } from "@agenttrace/shared";
import type { ModelPrice } from "@agenttrace/shared";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";

const port = Number(process.env.PORT ?? 4318);
const host = process.env.HOST ?? "127.0.0.1";
const dbPath = process.env.AGENTTRACE_DB ?? join(homedir(), ".agenttrace", "agenttrace.db");
const uiCandidate = process.env.AGENTTRACE_UI ?? resolve(import.meta.dirname, "../../client/dist");

function envPricing(): ModelPrice[] {
  const path = process.env.AGENTTRACE_PRICING;
  if (!path) return [];
  try {
    return parsePricingRules(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    console.error(`agenttrace: invalid pricing file ${path}: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

const db = openDatabase(dbPath);
const app = createApp({ db, clientDist: existsSync(uiCandidate) ? uiCandidate : undefined, pricing: envPricing() });
const server = app.listen(port, host, () => {
  console.log(`agenttrace API listening on http://${host}:${port}`);
  console.log(`database: ${dbPath}`);
});

let closing = false;
const shutdown = (): void => {
  if (closing) return;
  closing = true;
  server.close(() => {
    db.close();
    process.exit(0);
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
