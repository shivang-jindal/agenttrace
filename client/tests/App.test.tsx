import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.tsx";
import { aggregates, file, promptEvent, session, span, stats, toolCallEvent } from "./fixtures.ts";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

const sessionPage = { items: [session], total: 1, limit: 50, offset: 0, nextOffset: null };
const detail = { session, aggregates };
const eventsPage = { items: [toolCallEvent, promptEvent], total: 2, limit: 500, offset: 0, nextOffset: null };
const spansPage = { items: [span] };
const filesPage = { items: [file] };

describe("App", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/events")) return jsonResponse(eventsPage);
        if (url.includes("/spans")) return jsonResponse(spansPage);
        if (url.includes("/files")) return jsonResponse(filesPage);
        if (url.includes("/api/stats")) return jsonResponse(stats);
        if (/\/api\/sessions\/ses_1$/.test(url)) return jsonResponse(detail);
        if (url.includes("/api/sessions")) return jsonResponse(sessionPage);
        throw new Error(`unexpected fetch: ${url}`);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads sessions, opens one, and switches to files", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: /Demo session/ }));
    expect(await screen.findByRole("heading", { name: "Demo session", level: 1 })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Tool Edit, status ok, duration 1.20s" })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: /Files \(1\)/ }));
    expect(await screen.findByText("src/a.ts")).toBeTruthy();
  });

  it("shows an error state when the API is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    render(<App />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("network down");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
