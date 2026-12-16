import { afterEach, describe, expect, it } from "vitest";
import { allEvents, getEvent, listEvents } from "../src/storage/events.ts";
import { ingestEvents } from "../src/storage/ingest.ts";
import type { Db } from "../src/db.ts";
import { makeEvent, memoryDb, sampleSession } from "./helpers.ts";

describe("event queries", () => {
  let db: Db | undefined;
  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it("filters, searches and pages events", () => {
    db = memoryDb();
    ingestEvents(db, sampleSession());
    ingestEvents(db, [makeEvent("ses_demo", "prompt", { text: "Fix another thing", role: "assistant" }, 7)]);

    expect(listEvents(db, "ses_demo", { type: "prompt", limit: 50, offset: 0 }).total).toBe(2);
    expect(listEvents(db, "ses_demo", { actor: "tool", limit: 50, offset: 0 }).total).toBe(1);
    const searched = listEvents(db, "ses_demo", { q: "failing", limit: 50, offset: 0 });
    expect(searched.total).toBe(1);
    expect(searched.items[0]?.type).toBe("prompt");

    const page = listEvents(db, "ses_demo", { limit: 3, offset: 0 });
    expect(page.items).toHaveLength(3);
    expect(page.nextOffset).toBe(3);

    const events = allEvents(db, "ses_demo");
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(getEvent(db, events[0]!.id)?.type).toBe("session.start");
    expect(getEvent(db, "missing")).toBeNull();
  });
});
