import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Timeline } from "../src/components/Timeline.tsx";
import { errorSpan, span, toolCallEvent } from "./fixtures.ts";

describe("Timeline", () => {
  it("renders a waterfall with durations and statuses", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <Timeline
        spans={[span, errorSpan]}
        events={[toolCallEvent]}
        selectedEventId={toolCallEvent.id}
        onSelectEvent={onSelect}
      />,
    );

    const editButton = screen.getByRole("button", { name: "Tool Edit, status ok, duration 1.20s" });
    expect(editButton.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Tool Bash, status error, duration 500ms, no matching event" })).toBeTruthy();

    await user.click(editButton);
    expect(onSelect).toHaveBeenCalledWith(toolCallEvent);
  });

  it("marks spans with no matching event as unavailable instead of a dead button", () => {
    render(<Timeline spans={[errorSpan]} events={[]} selectedEventId={null} onSelectEvent={() => {}} />);
    const button = screen.getByRole("button", { name: "Tool Bash, status error, duration 500ms, no matching event" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("title")).toContain("No matching tool event");
  });

  it("keeps a zero-duration span at the end of the range inside the track", () => {
    const early = { ...span, id: "spn_early", toolCallId: null, startedAt: "2026-01-02T03:00:00.000Z", endedAt: "2026-01-02T03:00:01.000Z", durationMs: 1000 };
    const late = { ...span, id: "spn_late", toolCallId: null, name: "Bash", status: "running" as const, startedAt: "2026-01-02T03:00:10.000Z", endedAt: null, durationMs: null };
    render(<Timeline spans={[early, late]} events={[]} selectedEventId={null} onSelectEvent={() => {}} />);
    const bars = document.querySelectorAll<HTMLElement>(".timeline-bar");
    for (const bar of bars) {
      const offset = Number.parseFloat(bar.style.marginLeft);
      const width = Number.parseFloat(bar.style.width);
      expect(offset + width).toBeLessThanOrEqual(100);
    }
  });

  it("shows an empty state without spans", () => {
    render(<Timeline spans={[]} events={[]} selectedEventId={null} onSelectEvent={() => {}} />);
    expect(screen.getByText("No tool calls recorded")).toBeTruthy();
  });
});
