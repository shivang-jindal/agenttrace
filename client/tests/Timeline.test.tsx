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
    expect(screen.getByRole("button", { name: "Tool Bash, status error, duration 500ms" })).toBeTruthy();

    await user.click(editButton);
    expect(onSelect).toHaveBeenCalledWith(toolCallEvent);
  });

  it("shows an empty state without spans", () => {
    render(<Timeline spans={[]} events={[]} selectedEventId={null} onSelectEvent={() => {}} />);
    expect(screen.getByText("No tool calls recorded")).toBeTruthy();
  });
});
