import type { FileChangeView } from "@agenttrace/shared";
import { all, integer, nullableText, text } from "../db.ts";
import type { Db, Row } from "../db.ts";

function toFileChangeView(row: Row): FileChangeView {
  return {
    id: text(row.id),
    sessionId: text(row.session_id),
    eventId: text(row.event_id),
    path: text(row.path),
    change: text(row.change, "modify") as FileChangeView["change"],
    additions: integer(row.additions),
    deletions: integer(row.deletions),
    patch: nullableText(row.patch),
    ts: text(row.ts),
  };
}

export function listFileChanges(db: Db, sessionId: string): FileChangeView[] {
  return all(db, "SELECT * FROM file_changes WHERE session_id = ? ORDER BY ts ASC, id ASC", sessionId).map(toFileChangeView);
}
