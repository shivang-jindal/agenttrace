import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EventInspector } from "../src/components/EventInspector.tsx";
import { promptEvent } from "./fixtures.ts";

describe("EventInspector", () => {
  it("shows event metadata, redaction notice and payload", () => {
    render(<EventInspector event={promptEvent} />);
    expect(screen.getByText("Event inspector")).toBeTruthy();
    expect(screen.getByText("2 value(s) were redacted before this event was stored.")).toBeTruthy();
    const payload = screen.getByLabelText("Event data JSON");
    expect(payload.textContent).toContain("hello world");
    expect(payload.textContent).toContain('"role": "user"');
  });

  it("shows a hint when nothing is selected", () => {
    render(<EventInspector event={null} />);
    expect(screen.getByText("Select a tool call or event to inspect its payload.")).toBeTruthy();
  });

  it("breaks redactions down by rule when details exist", () => {
    render(
      <EventInspector
        event={{ ...promptEvent, redactionRules: [{ rule: "email", label: "Email address", count: 2 }] }}
      />,
    );
    expect(screen.getByText("2 value(s) were redacted before this event was stored:")).toBeTruthy();
    expect(screen.getByText("Email address")).toBeTruthy();
    expect(screen.getByText("×2")).toBeTruthy();
  });
});
