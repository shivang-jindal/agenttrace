import { useState } from "react";
import { formatTimestamp } from "@agenttrace/shared";
import type { EventView } from "@agenttrace/shared";
import { Badge } from "./Badge.tsx";

export function EventInspector({ event }: { event: EventView | null }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  if (!event) {
    return (
      <aside className="inspector inspector-empty" aria-label="Event inspector">
        <h3>Event inspector</h3>
        <p>Select a tool call or event to inspect its payload.</p>
      </aside>
    );
  }

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(event, null, 2));
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 1500);
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <aside className="inspector" aria-label="Event inspector">
      <div className="section-head">
        <h3>Event inspector</h3>
        <Badge>{event.type}</Badge>
      </div>
      <dl className="inspector-meta">
        <div>
          <dt>Seq</dt>
          <dd>#{event.seq}</dd>
        </div>
        <div>
          <dt>Actor</dt>
          <dd>{event.actor}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{formatTimestamp(event.ts)}</dd>
        </div>
        <div>
          <dt>Redacted</dt>
          <dd>{event.redactionCount}</dd>
        </div>
      </dl>
      {event.redactionRules && event.redactionRules.length > 0 ? (
        <div className="notice notice-warning">
          <p>{event.redactionCount} value(s) were redacted before this event was stored:</p>
          <ul className="redaction-list">
            {event.redactionRules.map((hit) => (
              <li key={hit.rule} className="redaction-item">
                <span className="redaction-label">{hit.label}</span>
                <code>{hit.rule}</code>
                <span className="redaction-count">×{hit.count}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : event.redactionCount > 0 ? (
        <p className="notice notice-warning">
          {event.redactionCount} value(s) were redacted before this event was stored.
        </p>
      ) : null}
      <pre className="code-block" tabIndex={0} aria-label="Event data JSON">
        <code>{JSON.stringify(event.data, null, 2)}</code>
      </pre>
      <button type="button" className="btn btn-secondary btn-small" onClick={() => void copy()}>
        {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy event JSON"}
      </button>
    </aside>
  );
}
