import { isRecord } from "../json.ts";
import { isEventType } from "../events.ts";

export type SourceFormat = "canonical" | "claude-code" | "opencode" | "hook" | "generic";

/**
 * Detect the shape of a batch of records. Only the first decisive record is
 * used; heterogeneous files are normalized one adapter at a time by callers.
 */
export function detectFormat(records: unknown[]): SourceFormat {
  for (const record of records) {
    if (!isRecord(record)) continue;
    if (record.schemaVersion !== undefined && isEventType(record.type)) return "canonical";
    if (typeof record.hook_event_name === "string") return "hook";
    const type = record.type;
    if (type === "system" || type === "assistant" || type === "user" || type === "result") {
      return "claude-code";
    }
    if (
      typeof type === "string" &&
      (type.startsWith("session.") || type.startsWith("message.") || type.startsWith("part.") || isRecord(record.properties))
    ) {
      return "opencode";
    }
  }
  return "generic";
}
