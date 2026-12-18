import { afterEach, describe, expect, it } from "vitest";
import { importLogText } from "../src/commands/import.ts";
import { runList } from "../src/commands/list.ts";
import { runStats } from "../src/commands/stats.ts";
import { startServer } from "../src/commands/serve.ts";
import type { ServeHandle } from "../src/commands/serve.ts";
import { claudeLog, fakeIo } from "./helpers.ts";

describe("remote mode", () => {
  let handle: ServeHandle | undefined;
  afterEach(async () => {
    await handle?.close();
    handle = undefined;
  });

  it("list and stats read from a running server when --server is set", async () => {
    handle = await startServer({ port: 0, host: "127.0.0.1", dbPath: ":memory:" });
    await importLogText(claudeLog, { dbPath: ":memory:", server: handle.url });

    const listIo = fakeIo();
    expect(await runList({ server: handle.url, json: true }, listIo)).toBe(0);
    const page = JSON.parse(listIo.stdoutLines[0] ?? "{}") as { items: Array<{ id: string }> };
    expect(page.items.map((item) => item.id)).toEqual(["ses_cli"]);

    const statsIo = fakeIo();
    expect(await runStats({ server: handle.url }, statsIo)).toBe(0);
    expect(statsIo.stdoutLines[0]).toContain("Sessions      1");
  });

  it("fails loudly when the server is unreachable", async () => {
    const io = fakeIo();
    await expect(runStats({ server: "http://127.0.0.1:1" }, io)).rejects.toThrow(/request failed|fetch failed/i);
  });
});
