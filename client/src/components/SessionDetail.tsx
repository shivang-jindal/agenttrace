import { useState } from "react";
import { formatTimestamp } from "@agenttrace/shared";
import { deleteSession, getSession } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { sourceTone, statusTone } from "../lib/tones.ts";
import { Badge } from "./Badge.tsx";
import { EventsTab } from "./EventsTab.tsx";
import { ExportButtons } from "./ExportButtons.tsx";
import { FilesTab } from "./FilesTab.tsx";
import { ErrorState, Loading } from "./StateViews.tsx";
import { Tabs } from "./Tabs.tsx";
import { TimelineTab } from "./TimelineTab.tsx";
import { TokenPanel } from "./TokenPanel.tsx";
import { RedactionReport } from "./RedactionReport.tsx";
import { ToolsTab } from "./ToolsTab.tsx";

export function SessionDetail({ sessionId, onDeleted }: { sessionId: string; onDeleted?: () => void }) {
  const detail = useAsync((signal) => getSession(sessionId, signal), [sessionId]);
  const [tab, setTab] = useState("timeline");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (detail.loading && !detail.data) {
    return (
      <div className="detail">
        <Loading label="Loading session" />
      </div>
    );
  }
  if (detail.error && !detail.data) {
    return (
      <div className="detail">
        <ErrorState message={detail.error.message} onRetry={detail.reload} />
      </div>
    );
  }
  if (!detail.data) return null;

  const { session, aggregates } = detail.data;
  const tabs = [
    { id: "timeline", label: "Timeline" },
    { id: "tools", label: `Tools (${session.toolCallCount})` },
    { id: "files", label: `Files (${aggregates.files.changes})` },
    { id: "events", label: `Events (${session.eventCount})` },
  ];

  const remove = async (): Promise<void> => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteSession(session.id);
      onDeleted?.();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
      setConfirmingDelete(false);
      setDeleting(false);
    }
  };

  return (
    <article className="detail" aria-labelledby="session-title">
      <header className="detail-header">
        <div className="detail-heading">
          <p className="eyebrow">Session replay</p>
          <h1 id="session-title">{session.title}</h1>
          <div className="detail-meta">
            <Badge tone={sourceTone(session.source)}>{session.source}</Badge>
            <Badge tone={statusTone(session.status)}>{session.status}</Badge>
            <span>{session.id}</span>
            <span>{session.model ?? "model unknown"}</span>
            <span>{session.cwd ?? "no working directory"}</span>
            <span>{formatTimestamp(session.startedAt)}</span>
          </div>
        </div>
        <div className="detail-actions">
          <ExportButtons sessionId={session.id} />
          {confirmingDelete ? (
            <div className="delete-confirm" role="group" aria-label="Confirm delete">
              <span className="delete-question">Delete this session and all its events?</span>
              <button type="button" className="btn btn-danger btn-small" disabled={deleting} onClick={() => void remove()}>
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setConfirmingDelete(true)}>
              Delete session
            </button>
          )}
          {deleteError ? (
            <p className="notice notice-warning" role="alert">
              Delete failed: {deleteError}
            </p>
          ) : null}
        </div>
      </header>

      <TokenPanel
        tokens={session.tokens}
        costUsd={session.costUsd}
        durationMs={aggregates.durationMs}
        tools={aggregates.tools}
      />

      <RedactionReport hits={aggregates.redactions} total={session.redactionCount} />

      <Tabs items={tabs} active={tab} onChange={setTab} />
      <section
        className="tab-panel"
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        tabIndex={0}
      >
        {tab === "timeline" ? <TimelineTab sessionId={session.id} /> : null}
        {tab === "tools" ? <ToolsTab sessionId={session.id} /> : null}
        {tab === "files" ? <FilesTab sessionId={session.id} /> : null}
        {tab === "events" ? <EventsTab sessionId={session.id} /> : null}
      </section>
    </article>
  );
}
