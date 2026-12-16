import { afterEach, describe, expect, it } from "vitest";
import { ingestEvents } from "../src/storage/ingest.ts";
import { searchEvents } from "../src/storage/search.ts";
import type { Db } from "../src/db.ts";
import { memoryDb, sampleSession } from "./helpers.ts";

describe("search", () => {
  let db: Db | undefined;
  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it("finds event text with a snippet", () => {
    db = memoryDb();
    ingestEvents(db, sampleSession());
    const result = searchEvents(db, "failing", 10, 0);
    expect(result.total).toBe(1);
    expect(result.items[0]?.sessionTitle).toBe("Demo session");
    expect(result.items[0]?.snippet).toContain("failing");
  });

  it("matches session titles", () => {
    db = memoryDb();
    ingestEvents(db, sampleSession());
    const result = searchEvents(db, "Demo", 10, 0);
    expect(result.total).toBe(7);
    expect(result.items.every((hit) => hit.sessionTitle === "Demo session")).toBe(true);
  });

  it("returns an empty page for no matches and pages results", () => {
    db = memoryDb();
    ingestEvents(db, sampleSession());
    expect(searchEvents(db, "zzz-nothing", 10, 0)).toMatchObject({ items: [], total: 0, nextOffset: null });
    const page = searchEvents(db, "Demo", 2, 2);
    expect(page.items).toHaveLength(2);
    expect(page.nextOffset).toBe(4);
  });
});
