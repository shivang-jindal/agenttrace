import { useState } from "react";
import type { EventView } from "@agenttrace/shared";
import { getEvents, getSpans } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { EventInspector } from "./EventInspector.tsx";
import { ErrorState, LoadMore, Loading } from "./StateViews.tsx";
import { Timeline } from "./Timeline.tsx";

const EVENT_PAGE = 500;

export function TimelineTab({ sessionId }: { sessionId: string }) {
  const [selected, setSelected] = useState<EventView | null>(null);
  const [eventLimit, setEventLimit] = useState(EVENT_PAGE);
  const events = useAsync((signal) => getEvents(sessionId, { limit: eventLimit }, signal), [sessionId, eventLimit]);
  const spans = useAsync((signal) => getSpans(sessionId, signal), [sessionId]);

  const loading = (events.loading && !events.data) || (spans.loading && !spans.data);
  const error = events.error ?? spans.error;

  if (loading) return <Loading label="Loading timeline" />;
  if (error) {
    return (
      <ErrorState
        message={error.message}
        onRetry={() => {
          events.reload();
          spans.reload();
        }}
      />
    );
  }
  if (!events.data || !spans.data) return null;

  return (
    <>
      <div className="timeline-layout">
        <Timeline
          spans={spans.data.items}
          events={events.data.items}
          selectedEventId={selected?.id ?? null}
          onSelectEvent={setSelected}
        />
        <EventInspector event={selected} />
      </div>
      <LoadMore
        shown={events.data.items.length}
        total={events.data.total}
        loading={events.loading}
        onLoad={() => setEventLimit((limit) => limit + EVENT_PAGE)}
      />
      {events.data.total > events.data.items.length ? (
        <p className="muted timeline-pager-note">
          Spans whose event is beyond the loaded events cannot be inspected until more are loaded.
        </p>
      ) : null}
    </>
  );
}
