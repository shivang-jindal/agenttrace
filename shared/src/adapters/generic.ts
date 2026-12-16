import { isRecord } from "../json.ts";
import { newEventId, newSessionId } from "../ids.ts";
import { isEventType, validateEvent } from "../events.ts";
import { EventEmitter, parseTimestamp, str } from "./common.ts";
import type { NormalizeContext, NormalizeResult } from "./common.ts";

const ACTORS = ["user", "assistant", "system", "tool"];

/**
 * Fallback adapter for loosely-shaped canonical records:
 * `{ sessionId, type: "prompt", text: "..." }` or full envelope objects.
 */
export function normalizeGeneric(records: unknown[], ctx: NormalizeContext = {}): NormalizeResult {
  const now = ctx.now ?? Date.now;
  const out = new EventEmitter(now, ctx.maxWarnings);

  for (const record of records) {
    if (!isRecord(record)) {
      out.warn("skipped a non-object generic record");
      continue;
    }
    const type = record.type;
    if (!isEventType(type)) {
      out.warn(`skipped generic record with unknown type ${JSON.stringify(type)}`);
      continue;
    }
    const sessionId = str(record.sessionId) ?? str(record.session_id) ?? ctx.defaultSessionId ?? newSessionId();
    const data: Record<string, unknown> = {
      ...record,
      ...(isRecord(record.data) ? record.data : {}),
    };
    if (type === "prompt" && data.role === undefined) data.role = "user";
    if (type === "session.start" && data.source === undefined) data.source = "generic";

    const actor = str(record.actor);
    const candidate = {
      id: str(record.id) ?? newEventId(),
      schemaVersion: 1,
      sessionId,
      seq: 0,
      ts: parseTimestamp(record.ts ?? record.timestamp ?? record.time, now),
      type,
      actor: actor !== undefined && ACTORS.includes(actor) ? actor : "system",
      data,
      ...(isRecord(record.meta) ? { meta: record.meta } : {}),
    };

    const result = validateEvent(candidate);
    if (result.ok) out.accept(result.value);
    else out.warn(`invalid generic ${type} event: ${result.errors.map((error) => `${error.path} ${error.message}`).join("; ")}`);
  }

  return out.result("generic");
}
