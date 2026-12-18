import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { importLogText } from "../src/commands/import.ts";
import { compareSessionContent, runDiff } from "../src/commands/diff.ts";
import { startServer } from "../src/commands/serve.ts";
import type { ServeHandle } from "../src/commands/serve.ts";
import { claudeLog, fakeIo, tempDir } from "./helpers.ts";

const otherLog = claudeLog
  .replaceAll("ses_cli", "ses_other")
  .replace("claude-sonnet-4-5", "claude-opus-4-5")
  .replace("dev@example.com", "ops@example.com");

describe("diff command", () => {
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
    await importLogText(otherLog, { dbPath: temp.dbPath });
    return temp;
  }

  it("compares two local sessions as JSON and Markdown", async () => {
    const { dbPath, dir } = await seeded();

    const jsonIo = fakeIo();
    expect(await runDiff(["ses_cli", "ses_other"], { db: dbPath, json: true }, jsonIo)).toBe(0);
    const comparison = JSON.parse(jsonIo.stdoutLines[0] ?? "{}") as {
      schema: string;
      a: { id: string };
      b: { id: string };
      metrics: { costUsd: { a: number; b: number; delta: number } };
    };
    expect(comparison).toMatchObject({ schema: "agenttrace/compare/v1", a: { id: "ses_cli" }, b: { id: "ses_other" } });
    expect(comparison.metrics.costUsd.a).not.toBe(comparison.metrics.costUsd.b);
    expect(comparison.metrics.costUsd.delta).toBeCloseTo(comparison.metrics.costUsd.b - comparison.metrics.costUsd.a, 8);

    const markdownIo = fakeIo();
    expect(await runDiff(["ses_cli", "ses_other"], { db: dbPath }, markdownIo)).toBe(0);
    expect(markdownIo.stdoutLines[0]).toContain("# Session comparison");

    const out = join(dir, "compare.md");
    const outIo = fakeIo();
    expect(await runDiff(["ses_cli", "ses_other"], { db: dbPath, out }, outIo)).toBe(0);
    expect(readFileSync(out, "utf8")).toContain("## Headline");
  });

  it("fails clearly for unknown sessions and missing arguments", async () => {
    const { dbPath } = await seeded();
    await expect(runDiff(["ses_cli", "nope"], { db: dbPath }, fakeIo())).rejects.toThrow("session nope was not found");
    await expect(runDiff(["ses_cli"], { db: dbPath }, fakeIo())).rejects.toThrow("usage: agenttrace diff");
  });

  it("compares through a running server", async () => {
    handle = await startServer({ port: 0, host: "127.0.0.1", dbPath: ":memory:" });
    await importLogText(claudeLog, { dbPath: ":memory:", server: handle.url });
    await importLogText(otherLog, { dbPath: ":memory:", server: handle.url });
    const comparison = await compareSessionContent({
      a: "ses_cli",
      b: "ses_other",
      dbPath: ":memory:",
      server: handle.url,
    });
    expect(comparison.metrics.events).toMatchObject({ a: 4, b: 4, delta: 0 });
  });
});
