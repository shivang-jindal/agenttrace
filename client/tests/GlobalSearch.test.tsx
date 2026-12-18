import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalSearch } from "../src/components/GlobalSearch.tsx";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

const hit = {
  eventId: "evt_9",
  sessionId: "ses_2",
  sessionTitle: "Second session",
  type: "tool.call",
  ts: "2026-01-02T03:00:09.000Z",
  snippet: "Bash npm test",
};

describe("GlobalSearch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("searches after the debounce and opens a result", async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return jsonResponse({ items: [hit], total: 1, limit: 20, offset: 0, nextOffset: null });
      }),
    );
    const onOpen = vi.fn();
    render(<GlobalSearch onOpenSession={onOpen} />);

    await user.type(screen.getByRole("searchbox", { name: "Search all sessions" }), "npm");
    expect(await screen.findByText("Second session")).toBeTruthy();
    expect(calls[0]).toContain("/api/search?q=npm");
    expect(screen.getByText("tool.call")).toBeTruthy();
    expect(screen.getByText("Bash npm test")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Second session/ }));
    expect(onOpen).toHaveBeenCalledWith("ses_2");
    expect((screen.getByRole("searchbox", { name: "Search all sessions" }) as HTMLInputElement).value).toBe("");
  });

  it("does not show a panel for a one-character query", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [], total: 0, limit: 20, offset: 0, nextOffset: null })));
    render(<GlobalSearch onOpenSession={() => {}} />);
    await user.type(screen.getByRole("searchbox", { name: "Search all sessions" }), "n");
    expect(screen.queryByLabelText("Search results")).toBeNull();
  });

  it("reports no matches", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [], total: 0, limit: 20, offset: 0, nextOffset: null })));
    render(<GlobalSearch onOpenSession={() => {}} />);
    await user.type(screen.getByRole("searchbox", { name: "Search all sessions" }), "zzz");
    expect(await screen.findByText("No matches for “zzz”.")).toBeTruthy();
  });

  it("surfaces an API error with a retry", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: { message: "search exploded" } }) }) as Response),
    );
    render(<GlobalSearch onOpenSession={() => {}} />);
    await user.type(screen.getByRole("searchbox", { name: "Search all sessions" }), "boom");
    expect(await screen.findByText("search exploded")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("clears the query on Escape", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [], total: 0, limit: 20, offset: 0, nextOffset: null })));
    const input = render(<GlobalSearch onOpenSession={() => {}} />).getByRole("searchbox", { name: "Search all sessions" });
    await user.type(input, "abc");
    await user.keyboard("{Escape}");
    expect((input as HTMLInputElement).value).toBe("");
  });
});
