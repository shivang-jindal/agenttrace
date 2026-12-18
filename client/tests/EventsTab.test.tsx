import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventsTab } from "../src/components/EventsTab.tsx";
import { promptEvent, toolCallEvent } from "./fixtures.ts";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

function eventCount(): number {
  const list = screen.getByRole("list", { name: "Events" });
  return within(list).getAllByRole("listitem").length;
}

describe("EventsTab", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pages past the first 200 events instead of silently truncating", async () => {
    const user = userEvent.setup();
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("limit=400")) {
          return jsonResponse({
            items: [toolCallEvent, promptEvent, { ...promptEvent, id: "evt_4", seq: 9 }],
            total: 3,
            limit: 400,
            offset: 0,
            nextOffset: null,
          });
        }
        return jsonResponse({ items: [toolCallEvent, promptEvent], total: 3, limit: 200, offset: 0, nextOffset: 2 });
      }),
    );
    render(<EventsTab sessionId="ses_1" />);

    expect(await screen.findByRole("button", { name: /Load more \(2 of 3\)/ })).toBeTruthy();
    expect(eventCount()).toBe(2);

    await user.click(screen.getByRole("button", { name: /Load more \(2 of 3\)/ }));
    await waitFor(() => expect(eventCount()).toBe(3));
    expect(urls[0]).toContain("limit=200");
    expect(urls[1]).toContain("limit=400");
    expect(screen.queryByRole("button", { name: /Load more/ })).toBeNull();
  });

  it("resets paging when a filter changes", async () => {
    const user = userEvent.setup();
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("limit=400")) {
          return jsonResponse({
            items: [toolCallEvent, promptEvent, { ...promptEvent, id: "evt_4", seq: 9 }],
            total: 3,
            limit: 400,
            offset: 0,
            nextOffset: null,
          });
        }
        return jsonResponse({ items: [toolCallEvent, promptEvent], total: 3, limit: 200, offset: 0, nextOffset: 2 });
      }),
    );
    render(<EventsTab sessionId="ses_1" />);

    await user.click(await screen.findByRole("button", { name: /Load more/ }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Load more/ })).toBeNull());

    await user.selectOptions(screen.getByRole("combobox", { name: "Type" }), "prompt");
    expect(await screen.findByRole("button", { name: /Load more \(2 of 3\)/ })).toBeTruthy();
    const last = urls[urls.length - 1]!;
    expect(last).toContain("type=prompt");
    expect(last).toContain("limit=200");
  });
});
