import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsFooter } from "../src/components/StatsFooter.tsx";
import { stats } from "./fixtures.ts";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

describe("StatsFooter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows local totals and the top tool", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(stats)));
    render(<StatsFooter />);
    expect(await screen.findByText("2 sessions · 9 events")).toBeTruthy();
    expect(screen.getByText("3.4k tokens · $1.75 est.")).toBeTruthy();
    expect(screen.getByText("Top tool: Edit (3)")).toBeTruthy();
  });

  it("stays hidden for an empty database", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ...stats, sessions: 0, events: 0 })));
    const { container } = render(<StatsFooter />);
    await vi.waitFor(() => expect(container.querySelector("footer")).toBeNull());
    expect(container.innerHTML).toBe("");
  });
});
