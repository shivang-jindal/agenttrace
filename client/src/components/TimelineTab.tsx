import { useState } from "react";
import type { EventView } from "@agenttrace/shared";
import { getEvents, getSpans } from "../api.ts";
import { useAsync } from "../hooks/useAsync.ts";
import { EventInspector } from "./EventInspector.tsx";
import { ErrorState, Loading } from "./StateViews.tsx";
import { Timeline } from "./Timeline.tsx";

export function TimelineTab({ sessionId }: { sessionId: string }) {
  const [selected, setSelected] = useState<EventView | null>(null);
  const events = useAsync((signal) => getEvents(sessionId, { limit: 500 }, signal), [sessionId]);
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
    <div className="timeline-layout">
      <Timeline
        spans={spans.data.items}
        events={events.data.items}
        selectedEventId={selected?.id ?? null}
        onSelectEvent={setSelected}
      />
      <EventInspector event={selected} />
    </div>
  );
}
