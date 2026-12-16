import { SCHEMA_VERSION } from "@agenttrace/shared";
import type { ExportBundle } from "@agenttrace/shared";
import type { Db } from "../db.ts";
import { getAggregates } from "./aggregates.ts";
import { allEvents } from "./events.ts";
import { listFileChanges } from "./files.ts";
import { getSession } from "./sessions.ts";

export function buildExportBundle(db: Db, sessionId: string, exportedAt = new Date().toISOString()): ExportBundle | null {
  const session = getSession(db, sessionId);
  if (!session) return null;
  const aggregates = getAggregates(db, sessionId);
  if (!aggregates) return null;
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    session,
    aggregates,
    events: allEvents(db, sessionId),
    files: listFileChanges(db, sessionId),
  };
}
