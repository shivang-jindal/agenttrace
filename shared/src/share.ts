import { formatDuration, formatTimestamp, formatUsd } from "./format.ts";
import { summarizeEvent } from "./events.ts";
import type { EventType } from "./events.ts";
import type { ExportBundle } from "./views.ts";

export interface ShareOptions {
  /** Include full prompt text in the timeline. Default true. */
  includePrompts?: boolean;
  /** Include tool input, output and errors in the timeline. Default true. */
  includeToolDetails?: boolean;
  /** Include unified diff patches for file changes. Default true. */
  includePatches?: boolean;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TYPE_CLASS: Record<EventType, string> = {
  "session.start": "type-session",
  "session.end": "type-session",
  prompt: "type-prompt",
  "tool.call": "type-tool",
  "tool.result": "type-tool",
  "file.edit": "type-file",
  "token.usage": "type-token",
  error: "type-error",
};

const STYLES = `
:root {
  color-scheme: dark;
  --bg: #0d1117; --panel: #151b23; --panel-2: #1b232d; --text: #e6edf3; --muted: #8b949e;
  --border: #2d333b; --accent: #7ee787; --accent-2: #79c0ff; --warn: #d29922; --bad: #f85149; --add: #3fb950; --del: #f85149;
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: light) {
  :root {
    color-scheme: light;
    --bg: #f6f8fa; --panel: #ffffff; --panel-2: #f0f3f6; --text: #1f2328; --muted: #59636e;
    --border: #d1d9e0; --accent: #1a7f37; --accent-2: #0969da; --warn: #9a6700; --bad: #d1242f; --add: #1a7f37; --del: #d1242f;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 1100px; margin: 0 auto; padding: 40px 24px 24px; }
h1 { margin: 6px 0 14px; font-size: 34px; line-height: 1.2; letter-spacing: -0.02em; overflow-wrap: anywhere; }
h2 { margin: 40px 0 12px; font-size: 20px; letter-spacing: -0.01em; }
a { color: var(--accent-2); }
.eyebrow { margin: 0; color: var(--accent); font-size: 12px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.chip { border: 1px solid var(--border); background: var(--panel); color: var(--muted); border-radius: 999px; padding: 2px 10px; font-size: 12px; }
.chip strong { color: var(--text); font-weight: 600; }
.meta { margin: 0; color: var(--muted); font-size: 13px; overflow-wrap: anywhere; }
.meta code { font-family: var(--mono); color: var(--text); }
.notice { margin: 14px 0 0; border: 1px solid var(--border); border-left: 3px solid var(--warn); background: var(--panel); border-radius: 8px; padding: 10px 14px; color: var(--muted); font-size: 13px; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin-top: 24px; }
.card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
.card-label { display: block; color: var(--muted); font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.card-value { display: block; margin-top: 2px; font-size: 22px; font-weight: 650; letter-spacing: -0.02em; }
table { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; font-size: 13px; }
th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--border); vertical-align: top; }
th { color: var(--muted); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; background: var(--panel-2); }
tr:last-child td { border-bottom: 0; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
.nowrap { white-space: nowrap; }
.mono, code, pre { font-family: var(--mono); }
.muted { color: var(--muted); }
.bad { color: var(--bad); }
.type { display: inline-block; border-radius: 6px; padding: 0 7px; font-size: 11px; font-weight: 650; border: 1px solid var(--border); white-space: nowrap; }
.type-session { color: var(--accent-2); }
.type-prompt { color: var(--accent); }
.type-tool { color: var(--warn); }
.type-file { color: #d2a8ff; }
.type-token { color: #56d4dd; }
.type-error { color: var(--bad); }
details { margin-top: 6px; }
details summary { cursor: pointer; color: var(--muted); font-size: 12px; }
pre { margin: 6px 0 0; padding: 10px 12px; background: var(--bg); border: 1px solid var(--border); border-radius: 8px; overflow: auto; max-height: 360px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.5; }
.file { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 10px 14px; margin-bottom: 10px; }
.file > summary { display: flex; flex-wrap: wrap; gap: 10px; align-items: baseline; color: var(--text); font-size: 14px; }
.file .path { font-family: var(--mono); font-weight: 600; overflow-wrap: anywhere; }
.diff { padding: 0; border: 0; background: transparent; max-height: 420px; }
.diff .line { display: block; }
.diff .add { color: var(--add); }
.diff .del { color: var(--del); }
.empty { color: var(--muted); font-style: italic; }
footer { max-width: 1100px; margin: 0 auto; padding: 8px 24px 40px; color: var(--muted); font-size: 12px; }
@media (max-width: 640px) { h1 { font-size: 26px; } main { padding-top: 24px; } th, td { padding: 7px 8px; } }
`;

function chip(label: string, value: string | null | undefined): string {
  return value ? `<span class="chip">${escapeHtml(label)} <strong>${escapeHtml(value)}</strong></span>` : "";
}

function card(label: string, value: string): string {
  return `<div class="card"><span class="card-label">${escapeHtml(label)}</span><span class="card-value">${escapeHtml(value)}</span></div>`;
}

function diffBlock(patch: string): string {
  const lines = patch.split("\n").map((line) => {
    const kind = line.startsWith("+") && !line.startsWith("+++") ? "add" : line.startsWith("-") && !line.startsWith("---") ? "del" : "ctx";
    return `<span class="line ${kind}">${escapeHtml(line)}</span>`;
  });
  return `<pre class="diff">${lines.join("")}</pre>`;
}

function eventDetails(event: ExportBundle["events"][number], options: Required<ShareOptions>): string {
  const blocks: string[] = [];
  if (event.type === "prompt" && options.includePrompts) {
    blocks.push(`<details><summary>Prompt text</summary><pre>${escapeHtml(event.data.text)}</pre></details>`);
  }
  if (event.type === "tool.call" && options.includeToolDetails && event.data.input !== undefined) {
    blocks.push(`<details><summary>Tool input</summary><pre>${escapeHtml(JSON.stringify(event.data.input, null, 2))}</pre></details>`);
  }
  if (event.type === "tool.result" && options.includeToolDetails) {
    if (event.data.output) blocks.push(`<details><summary>Tool output</summary><pre>${escapeHtml(event.data.output)}</pre></details>`);
    if (event.data.error) blocks.push(`<details><summary>Tool error</summary><pre class="bad">${escapeHtml(event.data.error)}</pre></details>`);
  }
  if (event.type === "error" && event.data.stack) {
    blocks.push(`<details><summary>Stack</summary><pre>${escapeHtml(event.data.stack)}</pre></details>`);
  }
  return blocks.join("");
}

/**
 * Render a session as one self-contained HTML file: inline styles, no
 * scripts, no external requests. Content is already redacted at ingest; the
 * options only trim what is shown, they are not a redaction pass.
 */
export function renderSessionHtml(bundle: ExportBundle, options: ShareOptions = {}): string {
  const resolved: Required<ShareOptions> = {
    includePrompts: options.includePrompts ?? true,
    includeToolDetails: options.includeToolDetails ?? true,
    includePatches: options.includePatches ?? true,
  };
  const { session, aggregates, events, files } = bundle;
  const out: string[] = [];

  out.push("<!doctype html>");
  out.push('<html lang="en">');
  out.push("<head>");
  out.push('<meta charset="utf-8" />');
  out.push('<meta name="viewport" content="width=device-width, initial-scale=1" />');
  out.push('<meta name="generator" content="AgentTrace" />');
  out.push(`<title>${escapeHtml(session.title)} · AgentTrace</title>`);
  out.push(`<style>${STYLES}</style>`);
  out.push("</head>");
  out.push("<body>");
  out.push("<main>");

  out.push('<header class="hero">');
  out.push('<p class="eyebrow">AgentTrace · session replay</p>');
  out.push(`<h1>${escapeHtml(session.title)}</h1>`);
  out.push(
    `<div class="chips">${chip("source", session.source)}${chip("model", session.model)}${chip("status", session.status)}${chip("session", session.id)}</div>`,
  );
  const cwd = session.cwd ? ` · <code>${escapeHtml(session.cwd)}</code>` : "";
  out.push(
    `<p class="meta">${escapeHtml(formatTimestamp(session.startedAt))} → ${escapeHtml(formatTimestamp(session.endedAt))}${cwd} · exported ${escapeHtml(formatTimestamp(bundle.exportedAt))}</p>`,
  );
  if (session.redactionCount > 0) {
    out.push(
      `<p class="notice">${session.redactionCount} secret value(s) were replaced with typed markers before this session was stored. Redaction is pattern-based and best-effort - review the file before sharing it.</p>`,
    );
  }
  out.push("</header>");

  out.push('<section class="cards" aria-label="Session totals">');
  out.push(card("Events", String(session.eventCount)));
  out.push(card("Tool calls", String(session.toolCallCount)));
  out.push(card("Files", String(session.fileCount)));
  out.push(card("Redactions", String(session.redactionCount)));
  out.push(card("Duration", formatDuration(aggregates.durationMs)));
  out.push(card("Cost estimate", formatUsd(session.costUsd)));
  out.push("</section>");

  out.push("<h2>Tokens</h2>");
  out.push("<table><thead><tr><th>Input</th><th>Output</th><th>Cache read</th><th>Cache write</th><th>Reasoning</th><th>Total</th></tr></thead><tbody>");
  const tokens = session.tokens;
  out.push(
    `<tr><td class="num">${tokens.input}</td><td class="num">${tokens.output}</td><td class="num">${tokens.cacheRead}</td><td class="num">${tokens.cacheWrite}</td><td class="num">${tokens.reasoning}</td><td class="num">${tokens.total}</td></tr>`,
  );
  out.push("</tbody></table>");

  out.push("<h2>Redactions</h2>");
  if (aggregates.redactions.length > 0) {
    out.push("<table><thead><tr><th>Rule</th><th>Label</th><th class=\"num\">Count</th></tr></thead><tbody>");
    for (const hit of aggregates.redactions) {
      out.push(`<tr><td class="mono">${escapeHtml(hit.rule)}</td><td>${escapeHtml(hit.label)}</td><td class="num">${hit.count}</td></tr>`);
    }
    out.push("</tbody></table>");
  } else if (session.redactionCount > 0) {
    out.push(`<p class="muted">${session.redactionCount} value(s) were redacted, but this session predates per-rule redaction details.</p>`);
  } else {
    out.push('<p class="empty">No secrets were redacted in this session.</p>');
  }

  out.push("<h2>Tools</h2>");
  if (aggregates.tools.length === 0) {
    out.push('<p class="empty">No tool calls recorded.</p>');
  } else {
    out.push(
      '<table><thead><tr><th>Tool</th><th class="num">Calls</th><th class="num">Errors</th><th class="num">Total</th><th class="num">Average</th><th class="num">Max</th></tr></thead><tbody>',
    );
    for (const tool of aggregates.tools) {
      const errors = tool.errors > 0 ? `<span class="bad">${tool.errors}</span>` : "0";
      out.push(
        `<tr><td class="mono">${escapeHtml(tool.name)}</td><td class="num">${tool.calls}</td><td class="num">${errors}</td><td class="num">${escapeHtml(formatDuration(tool.totalMs))}</td><td class="num">${escapeHtml(formatDuration(tool.avgMs))}</td><td class="num">${escapeHtml(formatDuration(tool.maxMs))}</td></tr>`,
      );
    }
    out.push("</tbody></table>");
  }

  out.push("<h2>File changes</h2>");
  if (files.length === 0) {
    out.push('<p class="empty">No file changes recorded.</p>');
  } else {
    for (const file of files) {
      out.push('<details class="file">');
      out.push(
        `<summary><span class="path">${escapeHtml(file.path)}</span><span class="chip">${escapeHtml(file.change)}</span><span class="muted">+${file.additions} / -${file.deletions} · ${escapeHtml(formatTimestamp(file.ts))}</span></summary>`,
      );
      if (file.patch) {
        out.push(resolved.includePatches ? diffBlock(file.patch) : '<p class="muted">Patch omitted from this export.</p>');
      } else {
        out.push('<p class="muted">No patch recorded for this change.</p>');
      }
      out.push("</details>");
    }
  }

  out.push("<h2>Timeline</h2>");
  if (events.length === 0) {
    out.push('<p class="empty">No events recorded.</p>');
  } else {
    out.push(
      '<table><thead><tr><th class="num">#</th><th>Time</th><th>Type</th><th>Actor</th><th>Summary</th><th class="num">Redacted</th></tr></thead><tbody>',
    );
    for (const event of events) {
      const summary =
        event.type === "prompt" && !resolved.includePrompts
          ? `${event.data.role} prompt (text omitted from this export)`
          : summarizeEvent(event);
      out.push("<tr>");
      out.push(`<td class="num">${event.seq}</td>`);
      out.push(`<td class="nowrap mono">${escapeHtml(formatTimestamp(event.ts))}</td>`);
      out.push(`<td><span class="type ${TYPE_CLASS[event.type]}">${escapeHtml(event.type)}</span></td>`);
      out.push(`<td>${escapeHtml(event.actor)}</td>`);
      out.push(`<td>${escapeHtml(summary)}${eventDetails(event, resolved)}</td>`);
      out.push(`<td class="num">${event.redactionCount || ""}</td>`);
      out.push("</tr>");
    }
    out.push("</tbody></table>");
  }

  out.push("</main>");
  out.push(
    `<footer>Generated by AgentTrace · local-first, zero cloud · ${events.length} event(s) · ${files.length} file change(s)</footer>`,
  );
  out.push("</body>");
  out.push("</html>");
  return `${out.join("\n")}\n`;
}
