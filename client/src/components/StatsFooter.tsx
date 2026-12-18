import { formatCount, formatTokens, formatUsd } from "@agenttrace/shared";
import { getStats } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";

/**
 * Local database totals in the sidebar footer. It stays out of the way when
 * the database is empty or the stats call fails, since the session list
 * already surfaces server errors.
 */
export function StatsFooter({ refreshKey = 0 }: { refreshKey?: number }) {
  const stats = useAsync((signal) => getStats(signal), [refreshKey]);
  if (!stats.data || stats.data.sessions === 0) return null;

  const { sessions, events, tokens, costUsd, tools } = stats.data;
  const top = tools[0];
  return (
    <footer className="sidebar-stats" aria-label="Local totals">
      <span>
        {formatCount(sessions)} sessions · {formatCount(events)} events
      </span>
      <span>
        {formatTokens(tokens)} tokens · {formatUsd(costUsd)} est.
      </span>
      {top ? (
        <span>
          Top tool: {top.name} ({formatCount(top.calls)})
        </span>
      ) : null}
    </footer>
  );
}
