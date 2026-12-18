import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exportSessionContent, runExport } from "../src/commands/export.ts";
import { importLogText } from "../src/commands/import.ts";
import { fakeIo, claudeLog, tempDir } from "./helpers.ts";

describe("export command", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  afterEach(() => {
    temp?.cleanup();
    temp = undefined;
  });

  async function seeded(): Promise<NonNullable<typeof temp>> {
    temp = tempDir();
    await importLogText(claudeLog, { dbPath: temp.dbPath });
    return temp;
  }

  it("exports Markdown, JSON and HTML", async () => {
    const { dbPath } = await seeded();
    const markdown = await exportSessionContent({ sessionId: "ses_cli", dbPath, format: "markdown" });
    expect(markdown).toContain("# ");
    expect(markdown).toContain("## Timeline");
    expect(markdown).toContain("[REDACTED:email]");

    const json = await exportSessionContent({ sessionId: "ses_cli", dbPath, format: "json" });
    expect((JSON.parse(json) as { session: { id: string } }).session.id).toBe("ses_cli");

    const html = await exportSessionContent({
      sessionId: "ses_cli",
      dbPath,
      format: "html",
      share: { includePrompts: false },
    });
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("<title>demo · AgentTrace</title>");
    expect(html).toContain("prompt (text omitted from this export)");
    expect(html).not.toContain("contact me at");
  });

  it("fails clearly for an unknown session", async () => {
    const { dbPath } = await seeded();
    await expect(exportSessionContent({ sessionId: "nope", dbPath, format: "json" })).rejects.toThrow("not found");
  });

  it("writes to --out and rejects bad formats", async () => {
    const { dbPath, dir } = await seeded();
    const out = join(dir, "session.json");
    const io = fakeIo();
    const code = await runExport(["ses_cli"], { db: dbPath, format: "json", out }, io);
    expect(code).toBe(0);
    expect(io.stdoutLines[0]).toContain("wrote");
    expect((JSON.parse(readFileSync(out, "utf8")) as { session: { id: string } }).session.id).toBe("ses_cli");

    const badIo = fakeIo();
    await expect(runExport(["ses_cli"], { db: dbPath, format: "xml" }, badIo)).rejects.toThrow("json, markdown or html");
  });
});
