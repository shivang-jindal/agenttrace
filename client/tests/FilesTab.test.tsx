import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileChangeView } from "@agenttrace/shared";
import { FilesTab } from "../src/components/FilesTab.tsx";
import { file } from "./fixtures.ts";

const docsFile: FileChangeView = {
  ...file,
  id: "fil_2",
  eventId: "evt_10",
  path: "docs/readme.md",
  change: "add",
  patch: null,
};

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

describe("FilesTab", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("filters file changes by path", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [file, docsFile] })));
    render(<FilesTab sessionId="ses_1" />);

    expect(await screen.findByText("src/a.ts")).toBeTruthy();
    expect(screen.getByText("docs/readme.md")).toBeTruthy();
    expect(screen.getByText("2 of 2 changes")).toBeTruthy();

    const filter = screen.getByRole("searchbox", { name: "Filter files" });
    await user.type(filter, "readme");
    expect(screen.queryByText("src/a.ts")).toBeNull();
    expect(screen.getByText("docs/readme.md")).toBeTruthy();
    expect(screen.getByText("1 of 2 changes")).toBeTruthy();

    await user.clear(filter);
    await user.type(filter, "zzz");
    expect(screen.getByText("No files match")).toBeTruthy();
  });

  it("shows an empty state when nothing was recorded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ items: [] })));
    render(<FilesTab sessionId="ses_1" />);
    expect(await screen.findByText("No file changes recorded")).toBeTruthy();
  });
});
