import { useState } from "react";
import { formatTimestamp } from "@agenttrace/shared";
import { searchEvents } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { useDebouncedValue } from "../hooks/useDebouncedValue.ts";
import { Badge } from "./Badge.tsx";

/**
 * Search across every stored session (event payloads, paths and titles).
 * Results open the session they belong to; the panel never blocks the page.
 */
export function GlobalSearch({ onOpenSession }: { onOpenSession: (sessionId: string) => void }) {
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 250);
  const term = debounced.trim();
  const active = term.length >= 2;

  const results = useAsync(
    (signal) => (active ? searchEvents(term, signal) : Promise.resolve(null)),
    [term],
  );

  const clear = (): void => setQuery("");

  return (
    <div className="global-search">
      <input
        type="search"
        value={query}
        aria-label="Search all sessions"
        placeholder="Search all sessions…"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            clear();
            event.currentTarget.blur();
          }
        }}
      />
      {active ? (
        <div className="global-search-panel" aria-label="Search results" aria-busy={results.loading}>
          {results.error ? (
            <div className="global-search-state">
              <span>{results.error.message}</span>
              <button type="button" className="btn btn-ghost btn-small" onClick={results.reload}>
                Retry
              </button>
            </div>
          ) : null}

          {!results.error && results.data === undefined ? (
            <p className="global-search-state muted" role="status">
              Searching…
            </p>
          ) : null}

          {results.data && results.data.items.length === 0 ? (
            <p className="global-search-state muted">No matches for “{term}”.</p>
          ) : null}

          {results.data && results.data.items.length > 0 ? (
            <>
              <ul className="global-search-list">
                {results.data.items.map((hit) => (
                  <li key={hit.eventId}>
                    <button
                      type="button"
                      className="global-search-hit"
                      onClick={() => {
                        onOpenSession(hit.sessionId);
                        clear();
                      }}
                    >
                      <span className="global-search-hit-head">
                        <Badge>{hit.type}</Badge>
                        <span className="global-search-session">{hit.sessionTitle}</span>
                        <span className="global-search-time">{formatTimestamp(hit.ts)}</span>
                      </span>
                      <span className="global-search-snippet">{hit.snippet}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {results.data.nextOffset !== null ? (
                <p className="global-search-state muted">
                  Showing the first {results.data.items.length} of {results.data.total} matches.
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
