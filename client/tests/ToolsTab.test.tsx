import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpanView } from "@agenttrace/shared";
import { ToolsTab } from "../src/components/ToolsTab.tsx";
import { errorSpan, span } from "./fixtures.ts";

const slowLate: SpanView = {
  ...span,
  id: "spn_3",
  toolCallId: "call_3",
  name: "Bash",
  status: "ok",
  startedAt: "2026-01-02T03:00:05.000Z",
  endedAt: "2026-01-02T03:00:07.000Z",
  durationMs: 2000,
  input: { command: "npm test" },
  output: "all good",
  error: null,
};

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

function stubSpans(items: SpanView[]): void {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items })));
}

function rowLabels(): Array<string | null> {
  return screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
}

describe("ToolsTab", () => {
  beforeEach(() => {
    stubSpans([span, errorSpan, slowLate]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("summarizes calls and ranks the slowest first", async () => {
    render(<ToolsTab sessionId="ses_1" />);
    expect(await screen.findByText("calls")).toBeTruthy();
    expect(screen.getByText("total tool time")).toBeTruthy();
    expect(rowLabels()).toEqual([
      "Bash call, status ok, duration 2.00s",
      "Edit call, status ok, duration 1.20s",
      "Bash call, status error, duration 500ms",
    ]);
  });

  it("expands a call to show its input and output", async () => {
    const user = userEvent.setup();
    render(<ToolsTab sessionId="ses_1" />);
    await user.click(await screen.findByRole("button", { name: "Bash call, status ok, duration 2.00s" }));
    expect(screen.getByLabelText("Tool input").textContent).toContain('"command": "npm test"');
    expect(screen.getByLabelText("Tool output").textContent).toBe("all good");
    await user.click(screen.getByRole("button", { name: "Bash call, status ok, duration 2.00s" }));
    expect(screen.queryByLabelText("Tool input")).toBeNull();
  });

  it("filters by tool and status and explains an empty result", async () => {
    const user = userEvent.setup();
    render(<ToolsTab sessionId="ses_1" />);
    await screen.findByText("calls");

    await user.selectOptions(screen.getByRole("combobox", { name: "Tool" }), "Bash");
    expect(rowLabels()).toHaveLength(2);

    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "error");
    expect(rowLabels()).toEqual(["Bash call, status error, duration 500ms"]);

    await user.selectOptions(screen.getByRole("combobox", { name: "Tool" }), "Edit");
    expect(screen.getByText("No tool calls match")).toBeTruthy();
  });

  it("switches between slowest and timeline order", async () => {
    const user = userEvent.setup();
    render(<ToolsTab sessionId="ses_1" />);
    await screen.findByText("calls");
    await user.selectOptions(screen.getByRole("combobox", { name: "Order" }), "timeline");
    expect(rowLabels()).toEqual([
      "Edit call, status ok, duration 1.20s",
      "Bash call, status error, duration 500ms",
      "Bash call, status ok, duration 2.00s",
    ]);
  });

  it("shows an empty state when the session has no spans", async () => {
    stubSpans([]);
    render(<ToolsTab sessionId="ses_1" />);
    expect(await screen.findByText("No tool calls recorded")).toBeTruthy();
  });

  it("surfaces a fetch error with a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: { message: "boom" } }) }) as Response),
    );
    render(<ToolsTab sessionId="ses_1" />);
    expect(await screen.findByText("boom")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
