import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CliIo } from "../src/io.ts";

export interface FakeIo extends CliIo {
  stdoutLines: string[];
  stderrLines: string[];
}

export function fakeIo(stdin = ""): FakeIo {
  const stdoutLines: string[] = [];
  const stderrLines: string[] = [];
  return {
    stdoutLines,
    stderrLines,
    stdout: (text) => stdoutLines.push(text),
    stderr: (text) => stderrLines.push(text),
    readStdin: async () => stdin,
  };
}

export function tempDir(): { dir: string; dbPath: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "agenttrace-cli-"));
  return {
    dir,
    dbPath: join(dir, "trace.db"),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export const claudeLog = [
  {
    type: "system",
    subtype: "init",
    session_id: "ses_cli",
    cwd: "/repo/demo",
    model: "claude-sonnet-4-5",
    timestamp: "2026-01-02T03:00:00.000Z",
  },
  {
    type: "assistant",
    session_id: "ses_cli",
    timestamp: "2026-01-02T03:00:01.000Z",
    message: {
      content: [{ type: "text", text: "contact me at dev@example.com" }],
      usage: { input_tokens: 10, output_tokens: 5 },
    },
  },
  {
    type: "result",
    subtype: "success",
    session_id: "ses_cli",
    duration_ms: 100,
    timestamp: "2026-01-02T03:00:02.000Z",
  },
]
  .map((record) => JSON.stringify(record))
  .join("\n");
