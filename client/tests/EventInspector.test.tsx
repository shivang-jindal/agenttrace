import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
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

  it("confirms a successful copy", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<EventInspector event={promptEvent} />);
    await user.click(screen.getByRole("button", { name: "Copy event JSON" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("hello world"));
  });

  it("reports a failed copy instead of pretending it worked", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
      configurable: true,
    });
    render(<EventInspector event={promptEvent} />);
    await user.click(screen.getByRole("button", { name: "Copy event JSON" }));
    expect(await screen.findByRole("button", { name: "Copy failed" })).toBeTruthy();
  });
});
