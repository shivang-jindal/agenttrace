import { afterEach, describe, expect, it } from "vitest";
import { deleteSession, getSession, listSessions } from "../src/storage/sessions.ts";
import { ingestEvents } from "../src/storage/ingest.ts";
import type { Db } from "../src/db.ts";
import { makeEvent, memoryDb, sampleSession } from "./helpers.ts";

describe("session queries", () => {
  let db: Db | undefined;
  afterEach(() => {
    db?.close();
    db = undefined;
  });

  function seed(): Db {
    const database = memoryDb();
    ingestEvents(database, sampleSession("ses_a"));
    ingestEvents(database, [
      makeEvent("ses_b", "session.start", { source: "claude-code", title: "Claude run", model: "claude-opus-4-5" }, 10),
      makeEvent("ses_b", "token.usage", { model: "claude-opus-4-5", input: 1_000_000, output: 0 }, 11),
    ]);
    ingestEvents(database, [
      makeEvent("ses_c", "session.start", { source: "generic", title: "Broken run" }, 20),
      makeEvent("ses_c", "error", { message: "crashed" }, 21),
    ]);
    return database;
  }

  it("lists sessions newest first by default", () => {
    db = seed();
    const page = listSessions(db, { sort: "recent", limit: 50, offset: 0 });
    expect(page.total).toBe(3);
    expect(page.items.map((session) => session.id)).toEqual(["ses_c", "ses_b", "ses_a"]);
  });

  it("filters by source, status and text", () => {
    db = seed();
    expect(listSessions(db, { source: "opencode", sort: "recent", limit: 50, offset: 0 }).items.map((s) => s.id)).toEqual(["ses_a"]);
    expect(listSessions(db, { status: "active", sort: "recent", limit: 50, offset: 0 }).items.map((s) => s.id)).toEqual(["ses_b"]);
    expect(listSessions(db, { q: "Claude run", sort: "recent", limit: 50, offset: 0 }).items.map((s) => s.id)).toEqual(["ses_b"]);
    expect(listSessions(db, { q: "sonnet", sort: "recent", limit: 50, offset: 0 }).items.map((s) => s.id)).toEqual(["ses_a"]);
    expect(listSessions(db, { q: "repo/demo", sort: "recent", limit: 50, offset: 0 }).items.map((s) => s.id)).toEqual(["ses_a"]);
  });

  it("sorts by cost and pages", () => {
    db = seed();
    expect(listSessions(db, { sort: "cost", limit: 50, offset: 0 }).items[0]?.id).toBe("ses_b");
    const first = listSessions(db, { sort: "recent", limit: 2, offset: 0 });
    expect(first.items).toHaveLength(2);
    expect(first.nextOffset).toBe(2);
    const second = listSessions(db, { sort: "recent", limit: 2, offset: 2 });
    expect(second.items).toHaveLength(1);
    expect(second.nextOffset).toBeNull();
  });

  it("deletes a session and cascades its events", () => {
    db = seed();
    expect(deleteSession(db, "ses_a")).toBe(true);
    expect(getSession(db, "ses_a")).toBeNull();
    const left = db.prepare("SELECT COUNT(*) AS n FROM events WHERE session_id = 'ses_a'").get();
    expect(Number(left?.n)).toBe(0);
    expect(deleteSession(db, "ses_a")).toBe(false);
  });
});
