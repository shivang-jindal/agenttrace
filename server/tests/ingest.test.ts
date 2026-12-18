import { afterEach, describe, expect, it } from "vitest";
import { parsePricingRules } from "@agenttrace/shared";
import { getAggregates } from "../src/storage/aggregates.ts";
import { allEvents, listEvents } from "../src/storage/events.ts";
import { listFileChanges } from "../src/storage/files.ts";
import { getSession } from "../src/storage/sessions.ts";
import { ingestEvents } from "../src/storage/ingest.ts";
import type { Db } from "../src/db.ts";
import { makeEvent, memoryDb, sampleSession } from "./helpers.ts";

describe("ingestion", () => {
  let db: Db | undefined;
  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it("stores a session, events, a span and a file change", () => {
    db = memoryDb();
    const result = ingestEvents(db, sampleSession());
    expect(result).toMatchObject({ ingested: 7, skipped: 0, sessions: ["ses_demo"], redactions: 0 });

    const session = getSession(db, "ses_demo");
    expect(session).toMatchObject({
      title: "Demo session",
      source: "opencode",
      status: "completed",
      eventCount: 7,
      toolCallCount: 1,
      fileCount: 1,
    });
    expect(session?.tokens).toMatchObject({ input: 1000, output: 500, cacheRead: 200, total: 1700 });
    expect(session?.costUsd).toBeCloseTo(0.01056, 6);

    const spans = db.prepare("SELECT * FROM spans").all();
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ name: "Edit", status: "ok", duration_ms: 1200, tool_call_id: "call_1" });

    const files = listFileChanges(db, "ses_demo");
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ path: "src/a.ts", change: "modify", additions: 1, deletions: 1 });
  });

  it("assigns sequence numbers and continues them on later batches", () => {
    db = memoryDb();
    ingestEvents(db, [makeEvent("ses_seq", "prompt", { text: "one", role: "user" }, 0)]);
    ingestEvents(db, [makeEvent("ses_seq", "prompt", { text: "two", role: "user" }, 1)]);
    const events = allEvents(db, "ses_seq");
    expect(events.map((event) => event.seq)).toEqual([1, 2]);
  });

  it("redacts secrets before storing and counts them", () => {
    db = memoryDb();
    const event = makeEvent(
      "ses_secret",
      "prompt",
      { text: "mail dev@example.com key sk-ant-api03-abcdefghijklmnop", role: "user" },
      0,
    );
    const result = ingestEvents(db, [event]);
    expect(result.redactions).toBe(2);
    expect(result.redactionRules).toEqual([
      { rule: "anthropic-key", label: "Anthropic API key", count: 1 },
      { rule: "email", label: "Email address", count: 1 },
    ]);

    const stored = db.prepare("SELECT data_json, redaction_count, redaction_json FROM events").get();
    expect(String(stored?.data_json)).not.toContain("dev@example.com");
    expect(String(stored?.data_json)).not.toContain("sk-ant-api03");
    expect(String(stored?.data_json)).toContain("[REDACTED:email]");
    expect(Number(stored?.redaction_count)).toBe(2);
    expect(JSON.parse(String(stored?.redaction_json))).toEqual([
      { rule: "anthropic-key", label: "Anthropic API key", count: 1 },
      { rule: "email", label: "Email address", count: 1 },
    ]);
    expect(getSession(db, "ses_secret")?.redactionCount).toBe(2);

    const aggregates = getAggregates(db, "ses_secret");
    expect(aggregates?.redactions).toEqual(result.redactionRules);
  });

  it("uses custom pricing rules for cost estimates", () => {
    db = memoryDb();
    const pricing = parsePricingRules([{ pattern: "claude-sonnet", label: "Contract", inputPerMTok: 1, outputPerMTok: 2 }]);
    ingestEvents(db, sampleSession("ses_price"), { pricing });
    // 1000 input * $1/M + 500 output * $2/M + 200 cache read * $0/M
    expect(getSession(db, "ses_price")?.costUsd).toBeCloseTo(0.002, 6);
  });

  it("keeps redaction details out of events that had none", () => {
    db = memoryDb();
    ingestEvents(db, [makeEvent("ses_clean", "prompt", { text: "nothing secret", role: "user" }, 0)]);
    const stored = db.prepare("SELECT redaction_json FROM events").get();
    expect(stored?.redaction_json).toBeNull();
    expect(getAggregates(db, "ses_clean")?.redactions).toEqual([]);
  });

  it("ingests a large batch with stable counters", () => {
    db = memoryDb();
    const events = [];
    for (let i = 0; i < 500; i += 1) {
      events.push(makeEvent("ses_big", "tool.call", { toolCallId: `call_${i}`, name: i % 2 === 0 ? "Edit" : "Bash" }, i));
      events.push(
        makeEvent("ses_big", "file.edit", { path: `src/f${i % 10}.ts`, change: "modify", additions: 1, deletions: 0 }, i),
      );
    }
    const result = ingestEvents(db, events);
    expect(result.ingested).toBe(1000);
    expect(result.skipped).toBe(0);
    expect(getSession(db, "ses_big")?.toolCallCount).toBe(500);
    expect(getSession(db, "ses_big")?.fileCount).toBe(10);
    expect(getAggregates(db, "ses_big")?.files).toMatchObject({ changes: 500, files: 10, additions: 500 });
  });

  it("skips duplicates instead of double-counting", () => {
    db = memoryDb();
    const events = sampleSession();
    ingestEvents(db, events);
    const second = ingestEvents(db, events);
    expect(second.ingested).toBe(0);
    expect(second.skipped).toBe(events.length);
    expect(getSession(db, "ses_demo")?.eventCount).toBe(events.length);
  });

  it("rejects invalid events with warnings and keeps the valid ones", () => {
    db = memoryDb();
    const result = ingestEvents(db, [
      { nope: true },
      makeEvent("ses_mixed", "prompt", { text: "valid", role: "user" }, 0),
    ]);
    expect(result.ingested).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.warnings[0]).toContain("rejected");
  });

  it("creates a completed span for an orphan tool result", () => {
    db = memoryDb();
    ingestEvents(db, [
      makeEvent("ses_orphan", "tool.result", { toolCallId: "lost", name: "Bash", status: "error", error: "boom", durationMs: 50 }, 0),
    ]);
    const span = db.prepare("SELECT * FROM spans").get();
    expect(span).toMatchObject({ tool_call_id: "lost", status: "error", duration_ms: 50, error: "boom" });
    expect(getSession(db, "ses_orphan")?.toolCallCount).toBe(1);
  });

  it("marks sessions as errored when an error event arrives", () => {
    db = memoryDb();
    ingestEvents(db, [makeEvent("ses_err", "error", { message: "kaboom" }, 0)]);
    expect(getSession(db, "ses_err")?.status).toBe("error");
  });

  it("derives a title from the first user prompt when none is given", () => {
    db = memoryDb();
    ingestEvents(db, [makeEvent("ses_title", "prompt", { text: "  Fix   the parser  ", role: "user" }, 0)]);
    expect(getSession(db, "ses_title")?.title).toBe("Fix the parser");
  });

  it("feeds the aggregates query", () => {
    db = memoryDb();
    ingestEvents(db, sampleSession());
    const aggregates = getAggregates(db, "ses_demo");
    expect(aggregates).not.toBeNull();
    expect(aggregates?.eventCounts.prompt).toBe(1);
    expect(aggregates?.tools[0]).toMatchObject({ name: "Edit", calls: 1, totalMs: 1200, avgMs: 1200, maxMs: 1200 });
    expect(aggregates?.files).toMatchObject({ changes: 1, files: 1, additions: 1, deletions: 1 });
    expect(aggregates?.durationMs).toBe(6000);
    expect(getAggregates(db, "nope")).toBeNull();

    const page = listEvents(db, "ses_demo", { limit: 2, offset: 0 });
    expect(page.items).toHaveLength(2);
    expect(page.nextOffset).toBe(2);
  });
});
