import { createEvent } from "@agenttrace/shared";
import type { EventDataMap, EventType, TraceEvent } from "@agenttrace/shared";
import { openDatabase } from "../src/db.ts";
import type { Db } from "../src/db.ts";

export function memoryDb(): Db {
  return openDatabase(":memory:");
}

let counter = 0;

export function ts(second: number): string {
  return new Date(Date.UTC(2026, 0, 2, 3, 0, second)).toISOString();
}

export function makeEvent<K extends EventType>(
  sessionId: string,
  type: K,
  data: EventDataMap[K],
  second = counter,
): TraceEvent {
  counter += 1;
  return createEvent({
    id: `evt_${sessionId}_${counter}`,
    sessionId,
    type,
    data,
    seq: counter,
    ts: ts(second),
  }) as TraceEvent;
}

export function sampleSession(sessionId = "ses_demo"): TraceEvent[] {
  return [
    makeEvent(sessionId, "session.start", { source: "opencode", cwd: "/repo/demo", title: "Demo session", model: "claude-sonnet-4-5" }, 0),
    makeEvent(sessionId, "prompt", { text: "Fix the failing test", role: "user" }, 1),
    makeEvent(sessionId, "tool.call", { toolCallId: "call_1", name: "Edit", input: { file_path: "src/a.ts" } }, 2),
    makeEvent(
      sessionId,
      "file.edit",
      { path: "src/a.ts", change: "modify", patch: "@@ -1 +1 @@\n-a\n+b", additions: 1, deletions: 1 },
      3,
    ),
    makeEvent(sessionId, "tool.result", { toolCallId: "call_1", name: "Edit", status: "ok", output: "ok", durationMs: 1200 }, 4),
    makeEvent(sessionId, "token.usage", { model: "claude-sonnet-4-5", input: 1000, output: 500, cacheRead: 200 }, 5),
    makeEvent(sessionId, "session.end", { reason: "success" }, 6),
  ];
}
