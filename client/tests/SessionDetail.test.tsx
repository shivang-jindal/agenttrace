import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionDetail } from "../src/components/SessionDetail.tsx";
import { aggregates, promptEvent, session, span, toolCallEvent } from "./fixtures.ts";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

interface Call {
  url: string;
  method?: string;
}

function stubApi(options: { deleteOk?: boolean } = {}): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (init?.method === "DELETE") {
        if (options.deleteOk === false) {
          return { ok: false, status: 500, json: async () => ({ error: { message: "delete broke" } }) } as Response;
        }
        return { ok: true, status: 204, json: async () => ({}) } as Response;
      }
      if (url.includes("/events")) {
        return jsonResponse({ items: [toolCallEvent, promptEvent], total: 2, limit: 500, offset: 0, nextOffset: null });
      }
      if (url.includes("/spans")) return jsonResponse({ items: [span] });
      if (/\/api\/sessions\/ses_1$/.test(url)) return jsonResponse({ session, aggregates });
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
  return calls;
}

describe("SessionDetail", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deletes a session after an explicit confirmation", async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    const onDeleted = vi.fn();
    render(<SessionDetail sessionId="ses_1" onDeleted={onDeleted} />);

    await user.click(await screen.findByRole("button", { name: "Delete session" }));
    expect(screen.getByText("Delete this session and all its events?")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Delete" }));

    await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(calls.find((call) => call.method === "DELETE")?.url).toContain("/api/sessions/ses_1");
  });

  it("cancels without calling the API", async () => {
    const user = userEvent.setup();
    const calls = stubApi();
    render(<SessionDetail sessionId="ses_1" />);

    await user.click(await screen.findByRole("button", { name: "Delete session" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Delete this session and all its events?")).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("reports a failed delete instead of closing the confirmation silently", async () => {
    const user = userEvent.setup();
    stubApi({ deleteOk: false });
    const onDeleted = vi.fn();
    render(<SessionDetail sessionId="ses_1" onDeleted={onDeleted} />);

    await user.click(await screen.findByRole("button", { name: "Delete session" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Delete failed: delete broke")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
