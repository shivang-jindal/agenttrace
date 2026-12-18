import { ingestEvents } from "@agenttrace/server";
import { openDatabase } from "@agenttrace/server";
import type { IngestResult, ModelPrice, TraceEvent } from "@agenttrace/shared";
import { postEvents } from "./http.ts";

export interface PersistOptions {
  dbPath: string;
  server?: string;
  /** Extra model price rules for local cost estimates. */
  pricing?: ModelPrice[];
}

/** Store events in the local SQLite file, or POST them to a running server. */
export async function persistEvents(events: TraceEvent[], options: PersistOptions): Promise<IngestResult> {
  if (options.server) return postEvents(options.server, events);
  const db = openDatabase(options.dbPath);
  try {
    return ingestEvents(db, events, { pricing: options.pricing });
  } finally {
    db.close();
  }
}
