import { formatDuration, formatUsd } from "./format.ts";
import type { Aggregates, FileChangeView, SessionSummary } from "./views.ts";

/** Everything the comparison needs about one session. */
export interface ComparisonInput {
  session: SessionSummary;
  aggregates: Aggregates;
  files: FileChangeView[];
}

export interface MetricDelta {
  a: number;
  b: number;
  delta: number;
  /** Relative change from A to B; null when A is zero and B is not. */
  pct: number | null;
}

export interface ToolComparison {
  name: string;
  a: { calls: number; errors: number; totalMs: number; maxMs: number };
  b: { calls: number; errors: number; totalMs: number; maxMs: number };
  calls: MetricDelta;
  totalMs: MetricDelta;
}

export interface FileComparison {
  path: string;
  status: "only-a" | "only-b" | "both";
  aChanges: number;
  bChanges: number;
  additions: MetricDelta;
  deletions: MetricDelta;
}

export const TOKEN_KEYS = ["input", "output", "cacheRead", "cacheWrite", "reasoning", "total"] as const;
export type TokenKey = (typeof TOKEN_KEYS)[number];

export interface SessionComparison {
  schema: "agenttrace/compare/v1";
  a: ComparisonSide;
  b: ComparisonSide;
  metrics: {
    events: MetricDelta;
    toolCalls: MetricDelta;
    files: MetricDelta;
    redactions: MetricDelta;
    costUsd: MetricDelta;
    durationMs: MetricDelta;
  };
  tokens: Record<TokenKey, MetricDelta>;
  tools: ToolComparison[];
  files: FileComparison[];
}

export interface ComparisonSide {
  id: string;
  title: string;
  source: string;
  model: string | null;
  status: string;
  startedAt: string;
  endedAt: string | null;
}

export function metricDelta(a: number, b: number): MetricDelta {
  const delta = b - a;
  const pct = a === 0 ? (b === 0 ? 0 : null) : delta / a;
  return { a, b, delta, pct };
}

function sideOf(input: ComparisonInput): ComparisonSide {
  const { session } = input;
  return {
    id: session.id,
    title: session.title,
    source: session.source,
    model: session.model,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
  };
}

interface FileTotals {
  changes: number;
  additions: number;
  deletions: number;
}

function totalsByPath(files: FileChangeView[]): Map<string, FileTotals> {
  const map = new Map<string, FileTotals>();
  for (const file of files) {
    const current = map.get(file.path) ?? { changes: 0, additions: 0, deletions: 0 };
    current.changes += 1;
    current.additions += file.additions;
    current.deletions += file.deletions;
    map.set(file.path, current);
  }
  return map;
}

function compareTools(a: Aggregates, b: Aggregates): ToolComparison[] {
  const names = new Set([...a.tools.map((tool) => tool.name), ...b.tools.map((tool) => tool.name)]);
  const empty = { calls: 0, errors: 0, totalMs: 0, maxMs: 0 };
  const rows = [...names].map((name) => {
    const left = a.tools.find((tool) => tool.name === name) ?? empty;
    const right = b.tools.find((tool) => tool.name === name) ?? empty;
    return {
      name,
      a: { calls: left.calls, errors: left.errors, totalMs: left.totalMs, maxMs: left.maxMs },
      b: { calls: right.calls, errors: right.errors, totalMs: right.totalMs, maxMs: right.maxMs },
      calls: metricDelta(left.calls, right.calls),
      totalMs: metricDelta(left.totalMs, right.totalMs),
    };
  });
  return rows.sort(
    (x, y) => Math.abs(y.totalMs.delta) - Math.abs(x.totalMs.delta) || Math.abs(y.calls.delta) - Math.abs(x.calls.delta) || x.name.localeCompare(y.name),
  );
}

function compareFiles(a: FileChangeView[], b: FileChangeView[]): FileComparison[] {
  const left = totalsByPath(a);
  const right = totalsByPath(b);
  const paths = new Set([...left.keys(), ...right.keys()]);
  const zero = { changes: 0, additions: 0, deletions: 0 };
  return [...paths]
    .sort((x, y) => x.localeCompare(y))
    .map((path) => {
      const l = left.get(path);
      const r = right.get(path);
      return {
        path,
        status: l && r ? "both" : l ? "only-a" : "only-b",
        aChanges: l?.changes ?? 0,
        bChanges: r?.changes ?? 0,
        additions: metricDelta((l ?? zero).additions, (r ?? zero).additions),
        deletions: metricDelta((l ?? zero).deletions, (r ?? zero).deletions),
      };
    });
}

/** Compare two sessions by cost, tokens, tools and touched files. Pure and deterministic. */
export function compareSessions(a: ComparisonInput, b: ComparisonInput): SessionComparison {
  const tokens = {} as Record<TokenKey, MetricDelta>;
  for (const key of TOKEN_KEYS) tokens[key] = metricDelta(a.session.tokens[key], b.session.tokens[key]);

  return {
    schema: "agenttrace/compare/v1",
    a: sideOf(a),
    b: sideOf(b),
    metrics: {
      events: metricDelta(a.session.eventCount, b.session.eventCount),
      toolCalls: metricDelta(a.session.toolCallCount, b.session.toolCallCount),
      files: metricDelta(a.session.fileCount, b.session.fileCount),
      redactions: metricDelta(a.session.redactionCount, b.session.redactionCount),
      costUsd: metricDelta(a.session.costUsd, b.session.costUsd),
      durationMs: metricDelta(a.aggregates.durationMs ?? 0, b.aggregates.durationMs ?? 0),
    },
    tokens,
    tools: compareTools(a.aggregates, b.aggregates),
    files: compareFiles(a.files, b.files),
  };
}

function cell(value: unknown): string {
  return String(value ?? "–")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

function signed(value: number): string {
  if (value === 0) return "0";
  return value > 0 ? `+${value}` : String(value);
}

function signedDuration(value: number): string {
  if (value === 0) return "0";
  return `${value > 0 ? "+" : "-"}${formatDuration(Math.abs(value))}`;
}

function signedUsd(value: number): string {
  if (value === 0) return "$0.00";
  return `${value > 0 ? "+" : "-"}${formatUsd(Math.abs(value))}`;
}

function pctSuffix(metric: MetricDelta): string {
  if (metric.delta === 0) return "";
  if (metric.pct === null) return " (new)";
  return ` (${metric.pct > 0 ? "+" : ""}${(metric.pct * 100).toFixed(1)}%)`;
}

function metricRow(
  label: string,
  metric: MetricDelta,
  format: (value: number) => string,
  formatDelta: (value: number) => string = format,
): string {
  return `| ${label} | ${format(metric.a)} | ${format(metric.b)} | ${formatDelta(metric.delta)}${pctSuffix(metric)} |`;
}

function sideLine(label: string, side: ComparisonSide): string {
  const model = side.model ? ` · ${side.model}` : "";
  return `- **${label}** · ${cell(side.title)} \`${side.id}\` · ${side.source}${model} · ${side.status}`;
}

/** Human-readable comparison. The JSON form is the SessionComparison itself. */
export function renderComparisonMarkdown(comparison: SessionComparison): string {
  const { a, b, metrics, tokens, tools, files } = comparison;
  const lines: string[] = [];
  const num = (value: number): string => String(value);

  lines.push("# Session comparison", "");
  lines.push(sideLine("A", a));
  lines.push(sideLine("B", b));
  lines.push("", `> Generated by AgentTrace. Cost figures are estimates from public list prices.`, "");

  lines.push("## Headline", "");
  lines.push("| Metric | A | B | Delta |", "| --- | ---: | ---: | ---: |");
  lines.push(metricRow("Events", metrics.events, num));
  lines.push(metricRow("Tool calls", metrics.toolCalls, num));
  lines.push(metricRow("Files touched", metrics.files, num));
  lines.push(metricRow("Redactions", metrics.redactions, num));
  lines.push(metricRow("Duration", metrics.durationMs, (value) => formatDuration(value), signedDuration));
  lines.push(metricRow("Cost estimate", metrics.costUsd, (value) => formatUsd(value), signedUsd));
  lines.push("");

  lines.push("## Tokens", "");
  lines.push("| Kind | A | B | Delta |", "| --- | ---: | ---: | ---: |");
  for (const key of TOKEN_KEYS) lines.push(metricRow(key, tokens[key], num));
  lines.push("");

  lines.push("## Tools", "");
  if (tools.length === 0) {
    lines.push("_No tool calls in either session._", "");
  } else {
    lines.push("| Tool | A calls | B calls | A time | B time | Δ time |", "| --- | ---: | ---: | ---: | ---: | ---: |");
    for (const tool of tools) {
      lines.push(
        `| ${cell(tool.name)} | ${tool.a.calls} | ${tool.b.calls} | ${formatDuration(tool.a.totalMs)} | ${formatDuration(tool.b.totalMs)} | ${signedDuration(tool.totalMs.delta)} |`,
      );
    }
    lines.push("");
  }

  lines.push("## Files", "");
  const both = files.filter((file) => file.status === "both");
  const onlyA = files.filter((file) => file.status === "only-a");
  const onlyB = files.filter((file) => file.status === "only-b");
  if (files.length === 0) {
    lines.push("_No file changes in either session._", "");
  }
  if (both.length > 0) {
    lines.push("### Touched by both", "");
    lines.push("| Path | A changes | B changes | Δ additions | Δ deletions |", "| --- | ---: | ---: | ---: | ---: |");
    for (const file of both) {
      lines.push(`| ${cell(file.path)} | ${file.aChanges} | ${file.bChanges} | ${signed(file.additions.delta)} | ${signed(file.deletions.delta)} |`);
    }
    lines.push("");
  }
  for (const [heading, list] of [
    ["Only in A", onlyA],
    ["Only in B", onlyB],
  ] as const) {
    if (list.length === 0) continue;
    lines.push(`### ${heading}`, "");
    for (const file of list) {
      const changes = file.status === "only-a" ? file.aChanges : file.bChanges;
      lines.push(
        `- ${cell(file.path)} · ${changes} change(s) · +${file.additions.a + file.additions.b} / -${file.deletions.a + file.deletions.b}`,
      );
    }
    lines.push("");
  }

  lines.push("---", "", "Generated by [AgentTrace](https://github.com/shivang-jindal/agenttrace) · local-first, zero cloud.", "");
  return lines.join("\n");
}

export function renderComparisonJson(comparison: SessionComparison): string {
  return `${JSON.stringify(comparison, null, 2)}\n`;
}
