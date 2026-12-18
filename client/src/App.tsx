import { useEffect, useState } from "react";
import { listSessions } from "./api.ts";
import { GlobalSearch } from "./components/GlobalSearch.tsx";
import { SessionDetail } from "./components/SessionDetail.tsx";
import { SessionFilters } from "./components/SessionFilters.tsx";
import { SessionList } from "./components/SessionList.tsx";
import { StatsFooter } from "./components/StatsFooter.tsx";
import { ErrorState, Loading } from "./components/StateViews.tsx";
import { ThemeToggle } from "./components/ThemeToggle.tsx";
import { Welcome } from "./components/Welcome.tsx";
import { useAsync } from "./hooks/useAsync.ts";
import { useTheme } from "./hooks/useTheme.ts";
import { DEFAULT_FILTERS } from "./lib/filters.ts";
import type { SessionFilterState } from "./lib/filters.ts";

export default function App() {
  const [filters, setFilters] = useState<SessionFilterState>({ ...DEFAULT_FILTERS });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const { theme, toggle } = useTheme();

  const sessions = useAsync(
    (signal) => listSessions({ ...filters, limit: 50 }, signal),
    [filters.q, filters.source, filters.status, filters.sort],
  );

  useEffect(() => {
    if (!selectedId || !sessions.data) return;
    if (!sessions.data.items.some((session) => session.id === selectedId)) setSelectedId(null);
  }, [sessions.data, selectedId]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          <span className="brand-name">AgentTrace</span>
          <span className="brand-tagline">flight recorder for AI coding agents</span>
        </div>
        <div className="topbar-actions">
          <GlobalSearch onOpenSession={setSelectedId} />
          <span className="local-pill" title="All data stays on this machine">
            local-first
          </span>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar" aria-labelledby="sessions-heading">
          <div className="sidebar-head">
            <h2 id="sessions-heading">Sessions</h2>
            {sessions.data ? <span className="count-pill">{sessions.data.total}</span> : null}
          </div>
          <SessionFilters value={filters} onChange={setFilters} />
          <div className="sidebar-body">
            {sessions.loading && !sessions.data ? <Loading label="Loading sessions" /> : null}
            {sessions.error ? <ErrorState message={sessions.error.message} onRetry={sessions.reload} /> : null}
            {sessions.data ? (
              <SessionList sessions={sessions.data.items} selectedId={selectedId} onSelect={setSelectedId} />
            ) : null}
          </div>
          <StatsFooter refreshKey={dataVersion} />
        </aside>

        <main id="main" className="main" tabIndex={-1}>
          {selectedId ? (
            <SessionDetail
              key={selectedId}
              sessionId={selectedId}
              onDeleted={() => {
                setSelectedId(null);
                setDataVersion((value) => value + 1);
                sessions.reload();
              }}
            />
          ) : (
            <Welcome sessionCount={sessions.data?.total ?? 0} />
          )}
        </main>
      </div>
    </div>
  );
}
