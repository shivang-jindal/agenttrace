import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parsePricingRules } from "@agenttrace/shared";
import { createApp } from "../src/app.ts";
import { openDatabase } from "../src/db.ts";
import type { Db } from "../src/db.ts";
import { sampleSession } from "./helpers.ts";

describe("HTTP API", () => {
  let db!: Db;
  let server!: Server;
  let base!: string;

  beforeAll(async () => {
    db = openDatabase(":memory:");
    const app = createApp({ db });
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    db.close();
  });

  it("reports health", async () => {
    const response = await fetch(`${base}/api/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; schemaVersion: number; frontend: string };
    expect(body).toMatchObject({ ok: true, schemaVersion: 1, frontend: "not-built" });
  });

  it("ingests events over HTTP", async () => {
    const response = await fetch(`${base}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ events: sampleSession("ses_api") }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ingested: number; sessions: string[] };
    expect(body.ingested).toBe(7);
    expect(body.sessions).toEqual(["ses_api"]);
  });

  it("lists and returns session detail", async () => {
    const list = (await (await fetch(`${base}/api/sessions`)).json()) as { total: number; items: Array<{ id: string }> };
    expect(list.total).toBe(1);
    expect(list.items[0]?.id).toBe("ses_api");

    const detail = (await (await fetch(`${base}/api/sessions/ses_api`)).json()) as {
      session: { title: string };
      aggregates: { tools: unknown[] };
    };
    expect(detail.session.title).toBe("Demo session");
    expect(detail.aggregates.tools).toHaveLength(1);
  });

  it("serves nested events, spans, files and aggregates", async () => {
    const events = (await (await fetch(`${base}/api/sessions/ses_api/events?type=prompt`)).json()) as { total: number };
    expect(events.total).toBe(1);

    const after = (await (await fetch(`${base}/api/sessions/ses_api/events?after=5`)).json()) as {
      total: number;
      items: Array<{ seq: number }>;
    };
    expect(after.total).toBe(2);
    expect(after.items.map((event) => event.seq)).toEqual([6, 7]);

    const spans = (await (await fetch(`${base}/api/sessions/ses_api/spans`)).json()) as { items: unknown[] };
    expect(spans.items).toHaveLength(1);

    const files = (await (await fetch(`${base}/api/sessions/ses_api/files`)).json()) as { items: Array<{ path: string }> };
    expect(files.items[0]?.path).toBe("src/a.ts");

    const aggregates = (await (await fetch(`${base}/api/sessions/ses_api/aggregates`)).json()) as {
      tokens: { input: number };
      files: { additions: number };
    };
    expect(aggregates.tokens.input).toBe(1000);
    expect(aggregates.files.additions).toBe(1);
  });

  it("exports JSON, Markdown and HTML as downloads", async () => {
    const json = await fetch(`${base}/api/sessions/ses_api/export?format=json`);
    expect(json.headers.get("content-disposition")).toContain("attachment;");
    expect((await json.json()) as { session: { id: string } }).toMatchObject({ session: { id: "ses_api" } });

    const markdown = await fetch(`${base}/api/sessions/ses_api/export?format=markdown`);
    expect(markdown.headers.get("content-type")).toContain("text/markdown");
    expect(await markdown.text()).toContain("# Demo session");

    const html = await fetch(`${base}/api/sessions/ses_api/export?format=html`);
    expect(html.headers.get("content-type")).toContain("text/html");
    expect(html.headers.get("content-disposition")).toContain(".html");
    const htmlText = await html.text();
    expect(htmlText).toContain("<!doctype html>");
    expect(htmlText).toContain("Demo session");

    const trimmed = await fetch(`${base}/api/sessions/ses_api/export?format=html&prompts=false&toolDetails=false&patches=false`);
    const trimmedText = await trimmed.text();
    expect(trimmedText).toContain("text omitted from this export");
    expect(trimmedText).not.toContain("@@ -1 +1 @@");

    const badBool = await fetch(`${base}/api/sessions/ses_api/export?format=html&prompts=maybe`);
    expect(badBool.status).toBe(400);
  });

  it("searches and reports stats", async () => {
    const search = (await (await fetch(`${base}/api/search?q=failing`)).json()) as { total: number };
    expect(search.total).toBe(1);
    const stats = (await (await fetch(`${base}/api/stats`)).json()) as { sessions: number; events: number };
    expect(stats).toMatchObject({ sessions: 1, events: 7 });
  });

  it("compares two sessions", async () => {
    await fetch(`${base}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ events: sampleSession("ses_api2") }),
    });
    const response = await fetch(`${base}/api/sessions/ses_api/compare/ses_api2`);
    expect(response.status).toBe(200);
    const comparison = (await response.json()) as {
      schema: string;
      a: { id: string };
      b: { id: string };
      metrics: { events: { a: number; b: number } };
      tools: Array<{ name: string }>;
    };
    expect(comparison).toMatchObject({ schema: "agenttrace/compare/v1", a: { id: "ses_api" }, b: { id: "ses_api2" } });
    expect(comparison.metrics.events).toMatchObject({ a: 7, b: 7 });
    expect(comparison.tools.map((tool) => tool.name)).toEqual(["Edit"]);

    const missing = await fetch(`${base}/api/sessions/ses_api/compare/nope`);
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { error: { message: string } }).error.message).toContain("nope");
  });

  it("returns structured errors", async () => {
    const missing = await fetch(`${base}/api/sessions/nope`);
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe("session_not_found");

    const badQuery = await fetch(`${base}/api/sessions?limit=0`);
    expect(badQuery.status).toBe(400);

    const noQuery = await fetch(`${base}/api/search`);
    expect(noQuery.status).toBe(400);

    const noRoute = await fetch(`${base}/api/does-not-exist`);
    expect(noRoute.status).toBe(404);

    const badJson = await fetch(`${base}/api/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{oops",
    });
    expect(badJson.status).toBe(400);
    expect(((await badJson.json()) as { error: { code: string } }).error.code).toBe("invalid_json");
  });

  it("serves a landing page when the UI is not built", async () => {
    const response = await fetch(base);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("AgentTrace API is running");
  });

  it("deletes a session", async () => {
    expect((await fetch(`${base}/api/sessions/ses_api`, { method: "DELETE" })).status).toBe(204);
    expect((await fetch(`${base}/api/sessions/ses_api`)).status).toBe(404);
  });

  it("applies pricing rules passed to createApp", async () => {
    const pricedDb = openDatabase(":memory:");
    const app = createApp({
      db: pricedDb,
      pricing: parsePricingRules([{ pattern: "claude-sonnet", inputPerMTok: 1, outputPerMTok: 2 }]),
    });
    const pricedServer = app.listen(0);
    await new Promise<void>((resolve) => pricedServer.once("listening", () => resolve()));
    const pricedBase = `http://127.0.0.1:${(pricedServer.address() as AddressInfo).port}`;
    try {
      await fetch(`${pricedBase}/api/ingest`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ events: sampleSession("ses_priced") }),
      });
      const detail = (await (await fetch(`${pricedBase}/api/sessions/ses_priced`)).json()) as {
        session: { costUsd: number };
      };
      expect(detail.session.costUsd).toBeCloseTo(0.002, 6);
    } finally {
      await new Promise<void>((resolve, reject) => pricedServer.close((error) => (error ? reject(error) : resolve())));
      pricedDb.close();
    }
  });
});
