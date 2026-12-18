import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import express from "express";
import type { Express } from "express";
import { SCHEMA_VERSION } from "@agenttrace/shared";
import type { ModelPrice } from "@agenttrace/shared";
import type { Db } from "./db.ts";
import { errorHandler } from "./http.ts";
import { ingestRouter } from "./routes/ingest.ts";
import { searchRouter } from "./routes/search.ts";
import { sessionsRouter } from "./routes/sessions.ts";
import { statsRouter } from "./routes/stats.ts";

export interface CreateAppOptions {
  db: Db;
  /** Directory containing the built Vite client. If absent, a landing page is served. */
  clientDist?: string;
  /** Extra model price rules used for cost estimates at ingest time. */
  pricing?: ModelPrice[];
}

function landingHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>AgentTrace API</title>
<style>
  :root { color-scheme: dark; --bg:#0d1117; --panel:#151b23; --text:#e6edf3; --muted:#8b949e; --accent:#7ee787; --border:#2d333b; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:var(--bg); color:var(--text);
         font:16px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; padding:24px; }
  main { max-width: 640px; background:var(--panel); border:1px solid var(--border); border-radius:16px; padding:32px; }
  h1 { margin:0 0 8px; font-size:28px; letter-spacing:-0.02em; }
  p { color:var(--muted); }
  code { background:#0d1117; border:1px solid var(--border); border-radius:6px; padding:2px 6px; color:var(--accent); }
  pre { background:#0d1117; border:1px solid var(--border); border-radius:10px; padding:16px; overflow:auto; }
  a { color:var(--accent); }
  .dot { display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--accent); margin-right:8px; }
</style>
</head>
<body>
<main>
  <h1><span class="dot"></span>AgentTrace API is running</h1>
  <p>The UI has not been built yet. The API is available under <code>/api</code>.</p>
  <pre>npm run build
agenttrace serve</pre>
  <p>Useful endpoints: <a href="/api/health">/api/health</a> · <a href="/api/sessions">/api/sessions</a> · <a href="/api/stats">/api/stats</a></p>
  <p>Local-first. Nothing leaves this machine unless you export it.</p>
</main>
</body>
</html>`;
}

export function createApp(options: CreateAppOptions): Express {
  const { db } = options;
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: "25mb" }));

  const dist = options.clientDist ? resolve(options.clientDist) : undefined;
  const indexFile = dist ? join(dist, "index.html") : undefined;
  const hasUi = Boolean(dist && indexFile && existsSync(indexFile));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      name: "agenttrace",
      version: "0.1.0",
      schemaVersion: SCHEMA_VERSION,
      frontend: hasUi ? "built" : "not-built",
      node: process.version,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.use("/api/sessions", sessionsRouter(db));
  app.use("/api/ingest", ingestRouter(db, options.pricing));
  app.use("/api/search", searchRouter(db));
  app.use("/api/stats", statsRouter(db));

  if (hasUi && dist && indexFile) {
    app.use(express.static(dist, { index: false, maxAge: "1h" }));
    app.get("/", (_req, res) => {
      res.sendFile(indexFile);
    });
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api") && req.accepts("html")) {
        res.sendFile(indexFile);
        return;
      }
      next();
    });
  } else {
    app.get("/", (_req, res) => {
      res.type("html").send(landingHtml());
    });
  }

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "API route not found" } });
  });

  app.use(errorHandler);
  return app;
}
