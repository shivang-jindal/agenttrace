import { formatDuration, formatTokens, formatUsd } from "@agenttrace/shared";
import type { TokenTotals, ToolStat } from "@agenttrace/shared";

export function TokenPanel({
  tokens,
  costUsd,
  durationMs,
  tools,
}: {
  tokens: TokenTotals;
  costUsd: number;
  durationMs: number | null;
  tools: ToolStat[];
}) {
  const metrics = [
    { label: "Input", value: formatTokens(tokens.input) },
    { label: "Output", value: formatTokens(tokens.output) },
    { label: "Cache read", value: formatTokens(tokens.cacheRead) },
    { label: "Cache write", value: formatTokens(tokens.cacheWrite) },
    { label: "Reasoning", value: formatTokens(tokens.reasoning) },
    { label: "Total", value: formatTokens(tokens.total) },
  ];
  const calls = tools.reduce((sum, tool) => sum + tool.calls, 0);
  const errors = tools.reduce((sum, tool) => sum + tool.errors, 0);

  return (
    <section className="token-panel" aria-label="Token and cost summary">
      <div className="metric-grid">
        {metrics.map((metric) => (
          <div className="metric" key={metric.label}>
            <span className="metric-label">{metric.label}</span>
            <span className="metric-value">{metric.value}</span>
          </div>
        ))}
      </div>
      <div className="metric-grid metric-grid-secondary">
        <div className="metric">
          <span className="metric-label">Cost estimate</span>
          <span className="metric-value">{formatUsd(costUsd)}</span>
        </div>
        <div className="metric">
          <span className="metric-label">Duration</span>
          <span className="metric-value">{formatDuration(durationMs)}</span>
        </div>
        <div className="metric">
          <span className="metric-label">Tool calls</span>
          <span className="metric-value">{calls}</span>
        </div>
        <div className="metric">
          <span className="metric-label">Errors</span>
          <span className="metric-value">{errors}</span>
        </div>
      </div>
    </section>
  );
}
