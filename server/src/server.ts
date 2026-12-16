import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createApp } from "./app.ts";
import { openDatabase } from "./db.ts";

const port = Number(process.env.PORT ?? 4318);
const host = process.env.HOST ?? "127.0.0.1";
const dbPath = process.env.AGENTTRACE_DB ?? join(homedir(), ".agenttrace", "agenttrace.db");
const uiCandidate = process.env.AGENTTRACE_UI ?? resolve(import.meta.dirname, "../../client/dist");

const db = openDatabase(dbPath);
const app = createApp({ db, clientDist: existsSync(uiCandidate) ? uiCandidate : undefined });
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
