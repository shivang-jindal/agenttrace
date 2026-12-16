import { describe, expect, it } from "vitest";
import { createEvent, isFileEditTool, summarizeEvent, validateEvent } from "../src/events.ts";
import { newId } from "../src/ids.ts";

const base = {
  id: "evt_test_1",
  sessionId: "ses_test_1",
  seq: 1,
  ts: "2026-01-02T03:04:05.000Z",
};

describe("trace events", () => {
  it("creates events with a schema version and default actor", () => {
    const event = createEvent({ ...base, type: "prompt", data: { text: "hello", role: "user" } });
    expect(event.schemaVersion).toBe(1);
    expect(event.actor).toBe("user");
    expect(validateEvent(event).ok).toBe(true);
  });

  it("rejects unknown event types", () => {
    const result = validateEvent({ ...createEvent({ ...base, type: "prompt", data: { text: "x", role: "user" } }), type: "nope" });
    expect(result.ok).toBe(false);
  });

  it("rejects malformed timestamps", () => {
    const event = { ...createEvent({ ...base, type: "prompt", data: { text: "x", role: "user" } }), ts: "yesterday" };
    expect(validateEvent(event).ok).toBe(false);
  });

  it("rejects missing required data fields", () => {
    const event = { ...createEvent({ ...base, type: "tool.call", data: { toolCallId: "t1", name: "Read" } }) };
    const result = validateEvent({ ...event, data: { toolCallId: "t1" } });
    expect(result.ok).toBe(false);
  });

  it("fills defaults for file edit counters", () => {
    const result = validateEvent({ ...base, schemaVersion: 1, type: "file.edit", actor: "assistant", data: { path: "src/a.ts", change: "modify" } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.data).toMatchObject({ additions: 0, deletions: 0 });
    }
  });

  it("summarizes events for humans", () => {
    const prompt = createEvent({ ...base, type: "prompt", data: { text: "fix the bug", role: "user" } });
    expect(summarizeEvent(prompt)).toBe("user: fix the bug");
    const tool = createEvent({ ...base, type: "tool.result", data: { toolCallId: "t", name: "Edit", status: "ok", durationMs: 120 } });
    expect(summarizeEvent(tool)).toBe("tool Edit ok in 120ms");
  });

  it("recognizes file edit tools", () => {
    expect(isFileEditTool("Edit")).toBe(true);
    expect(isFileEditTool("Write")).toBe(true);
    expect(isFileEditTool("Read")).toBe(false);
  });

  it("generates prefixed, unique ids", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId("evt")));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^evt_[0-9a-v]{9}[0-9a-z]{16}$/);
  });
});
