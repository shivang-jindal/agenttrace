import { existsSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { getSession, openDatabase } from "@agenttrace/server";
import { importLogText } from "../src/commands/import.ts";
import { claudeLog, tempDir } from "./helpers.ts";

describe("import command", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  afterEach(() => {
    temp?.cleanup();
    temp = undefined;
  });

  it("normalizes, redacts and stores a Claude log", async () => {
    temp = tempDir();
    const summary = await importLogText(claudeLog, { dbPath: temp.dbPath });
    expect(summary).toMatchObject({
      source: "claude-code",
      ingested: 4,
      skipped: 0,
      redactions: 1,
      redactionRules: [{ rule: "email", label: "Email address", count: 1 }],
      sessions: ["ses_cli"],
      dryRun: false,
    });
    expect(existsSync(temp.dbPath)).toBe(true);

    const db = openDatabase(temp.dbPath);
    try {
      const session = getSession(db, "ses_cli");
      expect(session?.eventCount).toBe(4);
      expect(session?.redactionCount).toBe(1);
      expect(session?.status).toBe("completed");
    } finally {
      db.close();
    }
  });

  it("dry-runs without creating the database", async () => {
    temp = tempDir();
    const summary = await importLogText(claudeLog, { dbPath: temp.dbPath, dryRun: true });
    expect(summary).toMatchObject({
      ingested: 4,
      redactions: 1,
      redactionRules: [{ rule: "email", label: "Email address", count: 1 }],
      dryRun: true,
    });
    expect(existsSync(temp.dbPath)).toBe(false);
  });

  it("keeps going when a JSONL line is invalid", async () => {
    temp = tempDir();
    const summary = await importLogText(`${claudeLog}\n{oops`, { dbPath: temp.dbPath });
    expect(summary.ingested).toBe(4);
    expect(summary.warnings[0]).toContain("line 4");
  });

  it("returns an empty summary for empty input", async () => {
    temp = tempDir();
    const summary = await importLogText("", { dbPath: temp.dbPath });
    expect(summary).toMatchObject({ ingested: 0, skipped: 0, sessions: [] });
    expect(existsSync(temp.dbPath)).toBe(false);
  });
});
