import { formatTokens, formatUsd } from "@agenttrace/shared";
import type { SessionSummary } from "@agenttrace/shared";
import { sourceTone, statusTone } from "../lib/tones.ts";
import { Badge } from "./Badge.tsx";
import { EmptyState } from "./StateViews.tsx";

function shortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function SessionList({
  sessions,
  selectedId,
  onSelect,
}: {
  sessions: SessionSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (sessions.length === 0) {
    return (
      <EmptyState
        title="No sessions yet"
        body="Import an agent log with `agenttrace import <file.jsonl>` and it will appear here."
      />
    );
  }

  return (
    <ul className="session-list" aria-label="Sessions">
      {sessions.map((session) => {
        const selected = session.id === selectedId;
        return (
          <li key={session.id}>
            <button
              type="button"
              className={`session-item${selected ? " is-selected" : ""}`}
              aria-current={selected ? "true" : undefined}
              onClick={() => onSelect(session.id)}
            >
              <span className="session-item-head">
                <span className="session-title">{session.title}</span>
                <span className="session-cost">{formatUsd(session.costUsd)}</span>
              </span>
              <span className="session-item-meta">
                <Badge tone={sourceTone(session.source)}>{session.source}</Badge>
                <Badge tone={statusTone(session.status)}>{session.status}</Badge>
                <span>{session.eventCount} ev</span>
                <span>{formatTokens(session.tokens.total)} tok</span>
                <span className="session-time">{shortTime(session.startedAt)}</span>
              </span>
              <span className="session-path">{session.cwd ?? session.model ?? "no path recorded"}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
