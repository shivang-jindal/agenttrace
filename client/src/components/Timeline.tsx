import { formatDuration } from "@agenttrace/shared";
import type { EventView, SpanView } from "@agenttrace/shared";
import { statusTone } from "../lib/tones.ts";
import { Badge } from "./Badge.tsx";
import { EmptyState } from "./StateViews.tsx";

function eventForSpan(span: SpanView, events: EventView[]): EventView | undefined {
  if (!span.toolCallId) return undefined;
  return events.find(
    (event) => (event.type === "tool.call" || event.type === "tool.result") && event.data.toolCallId === span.toolCallId,
  );
}

export function Timeline({
  spans,
  events,
  selectedEventId,
  onSelectEvent,
}: {
  spans: SpanView[];
  events: EventView[];
  selectedEventId: string | null;
  onSelectEvent: (event: EventView) => void;
}) {
  if (spans.length === 0) {
    return (
      <EmptyState
        title="No tool calls recorded"
        body="This session has no tool spans yet. Imports and hooks create spans as tools run."
      />
    );
  }

  const starts = spans.map((span) => Date.parse(span.startedAt)).filter((value) => Number.isFinite(value));
  const ends = spans
    .map((span) => {
      const start = Date.parse(span.startedAt);
      if (span.endedAt) return Date.parse(span.endedAt);
      return start + (span.durationMs ?? 0);
    })
    .filter((value) => Number.isFinite(value));
  const min = Math.min(...starts);
  const max = Math.max(...ends, min + 1);
  const range = Math.max(1, max - min);

  return (
    <section className="timeline" aria-labelledby="timeline-heading">
      <div className="section-head">
        <h3 id="timeline-heading">Tool waterfall</h3>
        <span className="legend">
          <span className="legend-item">
            <i className="legend-dot legend-ok" aria-hidden="true" /> ok
          </span>
          <span className="legend-item">
            <i className="legend-dot legend-error" aria-hidden="true" /> error
          </span>
          <span className="legend-item">
            <i className="legend-dot legend-running" aria-hidden="true" /> running
          </span>
        </span>
      </div>
      <ol className="timeline-list">
        {spans.map((span) => {
          const start = Date.parse(span.startedAt);
          const end = span.endedAt ? Date.parse(span.endedAt) : start + (span.durationMs ?? 0);
          const offset = Number.isFinite(start) ? ((start - min) / range) * 100 : 0;
          const width = Number.isFinite(end) ? Math.max(1.5, ((end - start) / range) * 100) : 1.5;
          const event = eventForSpan(span, events);
          const selected = Boolean(event && event.id === selectedEventId);
          const duration = formatDuration(span.durationMs);
          return (
            <li key={span.id}>
              <button
                type="button"
                className={`timeline-row${selected ? " is-selected" : ""}`}
                aria-pressed={selected}
                aria-label={`Tool ${span.name}, status ${span.status}, duration ${duration}`}
                onClick={() => {
                  if (event) onSelectEvent(event);
                }}
              >
                <span className="timeline-row-head">
                  <span className="timeline-name">{span.name}</span>
                  <Badge tone={statusTone(span.status)}>{span.status}</Badge>
                  <span className="timeline-duration">{duration}</span>
                </span>
                <span className="timeline-track" aria-hidden="true">
                  <span
                    className={`timeline-bar timeline-bar-${span.status}`}
                    style={{ marginLeft: `${Math.min(99, offset)}%`, width: `${Math.min(100, width)}%` }}
                  />
                </span>
                <span className="timeline-caption">
                  {span.toolCallId ?? "no call id"} · {span.output ? span.output.slice(0, 90) : "no output captured"}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
