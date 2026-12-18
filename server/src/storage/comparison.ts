import type { ComparisonInput, SessionComparison } from "@agenttrace/shared";
import { compareSessions } from "@agenttrace/shared";
import type { Db } from "../db.ts";
import { getAggregates } from "./aggregates.ts";
import { listFileChanges } from "./files.ts";
import { getSession } from "./sessions.ts";

/** Gather the session, aggregates and file changes a comparison needs. */
export function buildComparisonInput(db: Db, sessionId: string): ComparisonInput | null {
  const session = getSession(db, sessionId);
  if (!session) return null;
  const aggregates = getAggregates(db, sessionId);
  if (!aggregates) return null;
  return { session, aggregates, files: listFileChanges(db, sessionId) };
}

/** Compare two stored sessions, or null when either does not exist. */
export function compareSessionIds(db: Db, a: string, b: string): SessionComparison | null {
  const left = buildComparisonInput(db, a);
  const right = buildComparisonInput(db, b);
  if (!left || !right) return null;
  return compareSessions(left, right);
}
