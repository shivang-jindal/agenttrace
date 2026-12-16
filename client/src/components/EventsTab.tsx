import { useState } from "react";
import { EVENT_TYPES } from "@agenttrace/shared";
import type { EventType } from "@agenttrace/shared";
import { getEvents } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { useDebouncedValue } from "../hooks/useDebouncedValue.ts";
import { EventInspector } from "./EventInspector.tsx";
import { EventsTable } from "./EventsTable.tsx";
import { ErrorState, Loading } from "./StateViews.tsx";

export function EventsTab({ sessionId }: { sessionId: string }) {
  const [type, setType] = useState<EventType | "">("");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 250);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const events = useAsync(
    (signal) => getEvents(sessionId, { type, q: debouncedQuery || undefined, limit: 200 }, signal),
    [sessionId, type, debouncedQuery],
  );

  const selected = events.data?.items.find((event) => event.id === selectedId) ?? null;

  return (
    <div className="events-tab">
      <div className="events-toolbar">
        <label className="field field-inline">
          <span className="field-label">Type</span>
          <select value={type} onChange={(event) => setType(event.target.value as EventType | "")}>
            <option value="">All types</option>
            {EVENT_TYPES.map((eventType) => (
              <option key={eventType} value={eventType}>
                {eventType}
              </option>
            ))}
          </select>
        </label>
        <label className="field field-inline field-grow">
          <span className="field-label">Search events</span>
          <input
            type="search"
            value={query}
            placeholder="Tool name, file, error…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>

      {events.loading && !events.data ? <Loading label="Loading events" /> : null}
      {events.error ? <ErrorState message={events.error.message} onRetry={events.reload} /> : null}
      {events.data ? (
        <div className="events-layout">
          <EventsTable
            events={events.data.items}
            selectedId={selectedId}
            onSelect={(event) => setSelectedId(event.id)}
          />
          <EventInspector event={selected} />
        </div>
      ) : null}
    </div>
  );
}
