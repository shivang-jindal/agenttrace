import { afterEach, describe, expect, it } from "vitest";
import { importLogText } from "../src/commands/import.ts";
import { runTail, tailSession } from "../src/commands/tail.ts";
import { startServer } from "../src/commands/serve.ts";
import type { ServeHandle } from "../src/commands/serve.ts";
import { claudeLog, fakeIo, tempDir } from "./helpers.ts";

describe("tail command", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  let handle: ServeHandle | undefined;
  afterEach(async () => {
    temp?.cleanup();
    temp = undefined;
    await handle?.close();
    handle = undefined;
  });

  async function seeded(): Promise<NonNullable<typeof temp>> {
    temp = tempDir();
    await importLogText(claudeLog, { dbPath: temp.dbPath });
    return temp;
  }

  it("prints a finished session and stops at session.end", async () => {
    const { dbPath } = await seeded();
    const io = fakeIo();
    expect(await runTail(["ses_cli"], { db: dbPath, interval: "1" }, io)).toBe(0);
    expect(io.stdoutLines).toHaveLength(4);
    expect(io.stdoutLines[0]).toMatch(/^#1 {2}\d{2}:\d{2}:\d{2} {2}session\.start/);
    expect(io.stdoutLines[3]).toContain("session.end");
  });

  it("starts after a sequence number and can print JSON lines", async () => {
    const { dbPath } = await seeded();
    const io = fakeIo();
    await runTail(["ses_cli"], { db: dbPath, after: "3", json: true }, io);
    expect(io.stdoutLines).toHaveLength(1);
    const event = JSON.parse(io.stdoutLines[0] ?? "{}") as { seq: number; type: string; sessionId: string };
    expect(event).toMatchObject({ seq: 4, type: "session.end", sessionId: "ses_cli" });
  });

  it("--once prints the current page and exits without waiting for the end", async () => {
    const { dbPath } = await seeded();
    const io = fakeIo();
    expect(await runTail(["ses_cli"], { db: dbPath, after: "1", once: true }, io)).toBe(0);
    expect(io.stdoutLines).toHaveLength(3);
  });

  it("rejects an unknown session and bad flags", async () => {
    const { dbPath } = await seeded();
    await expect(runTail(["nope"], { db: dbPath }, fakeIo())).rejects.toThrow("not found");
    await expect(runTail(["ses_cli"], { db: dbPath, after: "-1" }, fakeIo())).rejects.toThrow("--after");
    await expect(runTail(["ses_cli"], { db: dbPath, interval: "0" }, fakeIo())).rejects.toThrow("--interval");
    await expect(runTail([], {}, fakeIo())).rejects.toThrow("usage: agenttrace tail");
  });

  it("follows a session through a running server", async () => {
    handle = await startServer({ port: 0, host: "127.0.0.1", dbPath: ":memory:" });
    await importLogText(claudeLog, { dbPath: ":memory:", server: handle.url });
    const io = fakeIo();
    expect(await runTail(["ses_cli"], { server: handle.url, once: true }, io)).toBe(0);
    expect(io.stdoutLines).toHaveLength(4);
  });

  it("polls again while the session is still running", async () => {
    const { dbPath } = await seeded();
    let calls = 0;
    const sleep = async (): Promise<void> => {
      calls += 1;
      if (calls >= 2) throw new Error("stop");
    };
    // after=4 hides the session.end event, so the loop polls, sleeps and polls again.
    await expect(tailSession({ sessionId: "ses_cli", dbPath, after: 4 }, fakeIo(), sleep)).rejects.toThrow("stop");
    expect(calls).toBe(2);
  });
});
