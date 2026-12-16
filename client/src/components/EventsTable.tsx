import { summarizeEvent } from "@agenttrace/shared";
import type { EventView } from "@agenttrace/shared";
import { Badge } from "./Badge.tsx";
import { EmptyState } from "./StateViews.tsx";

export function EventsTable({
  events,
  selectedId,
  onSelect,
}: {
  events: EventView[];
  selectedId: string | null;
  onSelect: (event: EventView) => void;
}) {
  if (events.length === 0) {
    return <EmptyState title="No matching events" body="Try a different type or search term." />;
  }
  return (
    <ol className="event-list" aria-label="Events">
      {events.map((event) => {
        const selected = event.id === selectedId;
        return (
          <li key={event.id}>
            <button
              type="button"
              className={`event-row${selected ? " is-selected" : ""}`}
              aria-current={selected ? "true" : undefined}
              onClick={() => onSelect(event)}
            >
              <span className="event-seq">#{event.seq}</span>
              <Badge>{event.type}</Badge>
              <span className="event-summary">{summarizeEvent(event)}</span>
              <span className="event-actor">{event.actor}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
