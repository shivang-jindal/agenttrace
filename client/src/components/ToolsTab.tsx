import { useState } from "react";
import { formatDuration, formatTimestamp } from "@agenttrace/shared";
import type { SpanView } from "@agenttrace/shared";
import { getSpans } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { statusTone } from "../lib/tones.ts";
import { Badge } from "./Badge.tsx";
import { EmptyState, ErrorState, Loading } from "./StateViews.tsx";

type SortOrder = "slowest" | "timeline";
type StatusFilter = "" | "ok" | "error" | "running";

function preview(span: SpanView): string {
  const body = span.error ?? span.output ?? "";
  const flat = body.replace(/\s+/g, " ").trim();
  if (!flat) return "no output captured";
  return flat.length > 120 ? `${flat.slice(0, 119)}…` : flat;
}

function durationOf(span: SpanView): number {
  return span.durationMs ?? -1;
}

export function ToolsTab({ sessionId }: { sessionId: string }) {
  const spans = useAsync((signal) => getSpans(sessionId, signal), [sessionId]);
  const [tool, setTool] = useState("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [sort, setSort] = useState<SortOrder>("slowest");
  const [expanded, setExpanded] = useState<string | null>(null);

  if (spans.loading && !spans.data) return <Loading label="Loading tool calls" />;
  if (spans.error) return <ErrorState message={spans.error.message} onRetry={spans.reload} />;
  if (!spans.data) return null;

  const all = spans.data.items;
  if (all.length === 0) {
    return (
      <EmptyState
        title="No tool calls recorded"
        body="Tool spans appear here once a log with tool calls is imported."
      />
    );
  }

  const names = [...new Set(all.map((span) => span.name))].sort((a, b) => a.localeCompare(b));
  const filtered = all.filter(
    (span) => (tool === "" || span.name === tool) && (status === "" || span.status === status),
  );
  const sorted = [...filtered].sort((a, b) =>
    sort === "slowest"
      ? durationOf(b) - durationOf(a) || a.startedAt.localeCompare(b.startedAt)
      : a.startedAt.localeCompare(b.startedAt) || durationOf(b) - durationOf(a),
  );

  const errors = all.filter((span) => span.status === "error").length;
  const totalMs = all.reduce((sum, span) => sum + Math.max(0, span.durationMs ?? 0), 0);
  const slowest = all.reduce<SpanView | null>(
    (best, span) => (best === null || durationOf(span) > durationOf(best) ? span : best),
    null,
  );

  return (
    <div className="tools-tab">
      <div className="tools-summary" aria-label="Tool call totals">
        <span>
          <strong>{all.length}</strong> calls
        </span>
        <span>
          <strong>{errors}</strong> errors
        </span>
        <span>
          <strong>{formatDuration(totalMs)}</strong> total tool time
        </span>
        {slowest ? (
          <span>
            slowest <strong>{slowest.name}</strong> {formatDuration(slowest.durationMs)}
          </span>
        ) : null}
      </div>

      <div className="events-toolbar">
        <label className="field field-inline">
          <span className="field-label">Tool</span>
          <select value={tool} onChange={(event) => setTool(event.target.value)}>
            <option value="">All tools</option>
            {names.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field field-inline">
          <span className="field-label">Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}>
            <option value="">Any status</option>
            <option value="ok">ok</option>
            <option value="error">error</option>
            <option value="running">running</option>
          </select>
        </label>
        <label className="field field-inline">
          <span className="field-label">Order</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortOrder)}>
            <option value="slowest">Slowest first</option>
            <option value="timeline">Timeline order</option>
          </select>
        </label>
      </div>

      {sorted.length === 0 ? (
        <EmptyState title="No tool calls match" body="Clear the tool or status filter to see the rest." />
      ) : (
        <ol className="span-list" aria-label="Tool calls">
          {sorted.map((span) => {
            const open = expanded === span.id;
            const duration = formatDuration(span.durationMs);
            return (
              <li key={span.id} className="span-item">
                <button
                  type="button"
                  className={`span-row${open ? " is-open" : ""}`}
                  aria-expanded={open}
                  aria-label={`${span.name} call, status ${span.status}, duration ${duration}`}
                  onClick={() => setExpanded(open ? null : span.id)}
                >
                  <span className="span-name">{span.name}</span>
                  <Badge tone={statusTone(span.status)}>{span.status}</Badge>
                  <span className="span-duration">{duration}</span>
                  <span className="span-time">{formatTimestamp(span.startedAt)}</span>
                  <span className="span-preview">{preview(span)}</span>
                  <span className="chevron" aria-hidden="true">
                    {open ? "▾" : "▸"}
                  </span>
                </button>
                {open ? (
                  <div className="span-details">
                    <dl className="inspector-meta">
                      <div>
                        <dt>Call ID</dt>
                        <dd>{span.toolCallId ?? "–"}</dd>
                      </div>
                      <div>
                        <dt>Started</dt>
                        <dd>{formatTimestamp(span.startedAt)}</dd>
                      </div>
                      <div>
                        <dt>Ended</dt>
                        <dd>{formatTimestamp(span.endedAt)}</dd>
                      </div>
                      <div>
                        <dt>Duration</dt>
                        <dd>{duration}</dd>
                      </div>
                    </dl>
                    {span.error ? (
                      <pre className="code-block" tabIndex={0} aria-label="Tool error">
                        <code>{span.error}</code>
                      </pre>
                    ) : null}
                    {span.input !== null ? (
                      <pre className="code-block" tabIndex={0} aria-label="Tool input">
                        <code>{JSON.stringify(span.input, null, 2)}</code>
                      </pre>
                    ) : null}
                    {span.output ? (
                      <pre className="code-block" tabIndex={0} aria-label="Tool output">
                        <code>{span.output}</code>
                      </pre>
                    ) : null}
                    {!span.error && !span.output && span.input === null ? (
                      <p className="muted">No input or output was captured for this call.</p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
