import { afterEach, describe, expect, it } from "vitest";
import { createEvent } from "@agenttrace/shared";
import { openDatabase } from "@agenttrace/server";
import { hookFromText, runHook } from "../src/commands/hook.ts";
import { fakeIo, tempDir } from "./helpers.ts";

describe("hook command", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  afterEach(() => {
    temp?.cleanup();
    temp = undefined;
  });

  it("records a pre/post tool pair and closes the span", async () => {
    temp = tempDir();
    const pre = JSON.stringify({
      session_id: "ses_hook",
      hook_event_name: "PreToolUse",
      tool_name: "Edit",
      tool_use_id: "toolu_h1",
      tool_input: { file_path: "a.ts", old_string: "a", new_string: "b" },
      cwd: "/repo",
    });
    const preOutcome = await hookFromText(pre, { dbPath: temp.dbPath });
    expect(preOutcome.code).toBe(0);
    expect(preOutcome.result?.ingested).toBe(2);

    const post = JSON.stringify({
      session_id: "ses_hook",
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_use_id: "toolu_h1",
      tool_response: { stdout: "edited" },
    });
    const postOutcome = await hookFromText(post, { dbPath: temp.dbPath });
    expect(postOutcome.code).toBe(0);

    const db = openDatabase(temp.dbPath);
    try {
      const span = db.prepare("SELECT * FROM spans WHERE tool_call_id = 'toolu_h1'").get();
      expect(span).toMatchObject({ status: "ok", output: "edited" });
      expect(span?.ended_at).not.toBeNull();
    } finally {
      db.close();
    }
  });

  it("swallows bad input unless --strict", async () => {
    temp = tempDir();
    const lenient = await hookFromText("{oops", { dbPath: temp.dbPath });
    expect(lenient.code).toBe(0);
    expect(lenient.error).toContain("invalid JSON");

    const strict = await hookFromText("{oops", { dbPath: temp.dbPath, strict: true });
    expect(strict.code).toBe(1);
  });

  it("accepts canonical events and redacts secrets", async () => {
    temp = tempDir();
    const canonical = createEvent({
      sessionId: "ses_canonical",
      type: "prompt",
      data: { text: "mail me at dev@example.com", role: "user" },
    });
    const outcome = await hookFromText(JSON.stringify(canonical), { dbPath: temp.dbPath });
    expect(outcome.code).toBe(0);
    expect(outcome.result).toMatchObject({ ingested: 1, redactions: 1 });
  });

  it("never writes to stdout", async () => {
    temp = tempDir();
    const io = fakeIo(JSON.stringify({ session_id: "ses_io", hook_event_name: "SessionStart", cwd: "/repo" }));
    const code = await runHook({ db: temp.dbPath }, io);
    expect(code).toBe(0);
    expect(io.stdoutLines).toEqual([]);
    expect(io.stderrLines[0]).toContain("captured");
  });
});
