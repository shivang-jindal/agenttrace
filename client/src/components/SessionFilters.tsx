import { SESSION_STATUSES, SOURCES } from "@agenttrace/shared";
import { DEFAULT_FILTERS, hasActiveFilters } from "../lib/filters.ts";
import type { SessionFilterState, Sort } from "../lib/filters.ts";

const SORTS: Array<{ value: Sort; label: string }> = [
  { value: "recent", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "cost", label: "Highest cost" },
  { value: "events", label: "Most events" },
];

export function SessionFilters({
  value,
  onChange,
}: {
  value: SessionFilterState;
  onChange: (next: SessionFilterState) => void;
}) {
  const update = <K extends keyof SessionFilterState>(key: K, next: SessionFilterState[K]): void => {
    onChange({ ...value, [key]: next });
  };

  return (
    <form className="filters" role="search" aria-label="Filter sessions" onSubmit={(event) => event.preventDefault()}>
      <label className="field">
        <span className="field-label">Search sessions</span>
        <input
          type="search"
          value={value.q}
          placeholder="Title, path or model"
          onChange={(event) => update("q", event.target.value)}
        />
      </label>
      <div className="filter-grid">
        <label className="field">
          <span className="field-label">Source</span>
          <select value={value.source} onChange={(event) => update("source", event.target.value)}>
            <option value="">All sources</option>
            {SOURCES.map((source) => (
              <option key={source} value={source}>
                {source}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Status</span>
          <select value={value.status} onChange={(event) => update("status", event.target.value)}>
            <option value="">Any status</option>
            {SESSION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Sort</span>
          <select value={value.sort} onChange={(event) => update("sort", event.target.value as Sort)}>
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {hasActiveFilters(value) ? (
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onChange({ ...DEFAULT_FILTERS })}>
          Clear filters
        </button>
      ) : null}
    </form>
  );
}
