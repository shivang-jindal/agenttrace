import { describe, expect, it } from "vitest";
import { createEvent } from "../src/events.ts";
import {
  detectFormat,
  normalizeClaude,
  normalizeGeneric,
  normalizeHook,
  normalizeJsonl,
  normalizeOpencode,
  parseJsonl,
} from "../src/adapters/index.ts";

const NOW = Date.UTC(2026, 0, 2, 3, 0, 0);

const claudeRecords = [
  {
    type: "system",
    subtype: "init",
    session_id: "ses_claude",
    cwd: "E:\\work\\demo",
    model: "claude-sonnet-4-5",
    timestamp: "2026-01-02T03:00:00.000Z",
  },
  {
    type: "assistant",
    session_id: "ses_claude",
    timestamp: "2026-01-02T03:00:01.000Z",
    message: {
      model: "claude-sonnet-4-5",
      content: [
        { type: "text", text: "I will read the file." },
        { type: "tool_use", id: "toolu_1", name: "Read", input: { file_path: "src/a.ts" } },
      ],
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 10 },
    },
  },
  {
    type: "user",
    session_id: "ses_claude",
    timestamp: "2026-01-02T03:00:02.500Z",
    message: {
      content: [{ type: "tool_result", tool_use_id: "toolu_1", content: [{ type: "text", text: "export const a = 1;" }] }],
    },
  },
  {
    type: "assistant",
    session_id: "ses_claude",
    timestamp: "2026-01-02T03:00:03.000Z",
    message: {
      content: [
        {
          type: "tool_use",
          id: "toolu_2",
          name: "Edit",
          input: { file_path: "src/a.ts", old_string: "a = 1", new_string: "a = 2" },
        },
      ],
    },
  },
  {
    type: "result",
    subtype: "success",
    session_id: "ses_claude",
    duration_ms: 4000,
    timestamp: "2026-01-02T03:00:05.000Z",
  },
];

describe("JSONL parsing", () => {
  it("parses lines, skips blanks and reports bad lines", () => {
    const parsed = parseJsonl('{"a":1}\n\n{"b":2}\nnot json\n');
    expect(parsed.records).toEqual([{ a: 1 }, { b: 2 }]);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.line).toBe(4);
  });

  it("accepts a JSON array export", () => {
    const parsed = parseJsonl('[{"a":1},{"a":2}]');
    expect(parsed.records).toHaveLength(2);
    expect(parsed.errors).toEqual([]);
  });
});

describe("format detection", () => {
  it("detects each supported shape", () => {
    expect(detectFormat([createEvent({ sessionId: "s", type: "prompt", data: { text: "x", role: "user" } })])).toBe("canonical");
    expect(detectFormat([{ type: "system", subtype: "init" }])).toBe("claude-code");
    expect(detectFormat([{ type: "session.created", properties: {} }])).toBe("opencode");
    expect(detectFormat([{ hook_event_name: "PreToolUse" }])).toBe("hook");
    expect(detectFormat([{ hello: "world" }])).toBe("generic");
  });
});

describe("Claude adapter", () => {
  it("normalizes a full Claude Code transcript", () => {
    const result = normalizeClaude(claudeRecords, { now: () => NOW });
    const types = result.events.map((event) => event.type);
    expect(types).toContain("session.start");
    expect(types).toContain("prompt");
    expect(types).toContain("tool.call");
    expect(types).toContain("tool.result");
    expect(types).toContain("file.edit");
    expect(types).toContain("token.usage");
    expect(types).toContain("session.end");
    expect(result.warnings).toEqual([]);
    expect(result.sessions).toEqual(["ses_claude"]);

    const toolResult = result.events.find((event) => event.type === "tool.result");
    expect(toolResult).toMatchObject({ data: { name: "Read", status: "ok", durationMs: 1500 } });

    const fileEdit = result.events.find((event) => event.type === "file.edit");
    expect(fileEdit).toMatchObject({ data: { path: "src/a.ts", change: "modify", additions: 1, deletions: 1 } });
    if (fileEdit?.type === "file.edit") expect(fileEdit.data.patch).toContain("+a = 2");

    const usage = result.events.find((event) => event.type === "token.usage");
    expect(usage).toMatchObject({ data: { input: 100, output: 20, cacheRead: 10, model: "claude-sonnet-4-5" } });
  });
});

describe("OpenCode adapter", () => {
  const records = [
    {
      type: "session.created",
      properties: {
        info: {
          id: "ses_oc",
          title: "Fix the bug",
          directory: "/repo",
          modelID: "claude-sonnet-4-5",
          time: { created: "2026-01-02T03:00:00.000Z" },
        },
      },
    },
    {
      type: "message.updated",
      properties: {
        info: {
          id: "msg_1",
          sessionID: "ses_oc",
          role: "assistant",
          modelID: "claude-sonnet-4-5",
          tokens: { input: 100, output: 10, cache: { read: 5, write: 2 } },
          cost: 0.01,
          time: { created: "2026-01-02T03:00:01.000Z" },
        },
      },
    },
    {
      type: "message.updated",
      properties: {
        info: {
          id: "msg_1",
          sessionID: "ses_oc",
          role: "assistant",
          modelID: "claude-sonnet-4-5",
          tokens: { input: 150, output: 20, cache: { read: 8, write: 2 } },
          cost: 0.02,
          time: { created: "2026-01-02T03:00:02.000Z" },
        },
      },
    },
    {
      type: "message.part.updated",
      properties: {
        part: {
          id: "prt_text",
          sessionID: "ses_oc",
          messageID: "msg_1",
          type: "text",
          text: "Here is the fix.",
          time: { start: 1760000000000, end: 1760000000100 },
        },
      },
    },
    {
      type: "message.part.updated",
      properties: {
        part: {
          id: "prt_tool",
          sessionID: "ses_oc",
          messageID: "msg_1",
          type: "tool",
          tool: "Edit",
          callID: "call_1",
          state: {
            status: "running",
            input: { file_path: "src/b.ts", old_string: "x", new_string: "y" },
            time: { start: 1760000000000 },
          },
        },
      },
    },
    {
      type: "message.part.updated",
      properties: {
        part: {
          id: "prt_tool",
          sessionID: "ses_oc",
          messageID: "msg_1",
          type: "tool",
          tool: "Edit",
          callID: "call_1",
          state: {
            status: "completed",
            input: { file_path: "src/b.ts", old_string: "x", new_string: "y" },
            output: "edited",
            time: { start: 1760000000000, end: 1760000000300 },
          },
        },
      },
    },
    { type: "session.idle" },
  ];

  it("coalesces cumulative token updates and streaming parts", () => {
    const result = normalizeOpencode(records, { now: () => NOW });
    const usage = result.events.filter((event) => event.type === "token.usage");
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ data: { input: 150, output: 20, cacheRead: 8, cacheWrite: 2, costUsd: 0.02 } });

    const prompts = result.events.filter((event) => event.type === "prompt");
    expect(prompts).toHaveLength(1);

    const calls = result.events.filter((event) => event.type === "tool.call");
    const results = result.events.filter((event) => event.type === "tool.result");
    expect(calls).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ data: { name: "Edit", status: "ok", durationMs: 300 } });

    const edits = result.events.filter((event) => event.type === "file.edit");
    expect(edits).toHaveLength(1);
    expect(result.events.at(-1)?.type).toBe("session.end");
  });
});

describe("hook adapter", () => {
  const base = { session_id: "ses_hook", cwd: "/repo" };

  it("maps SessionStart, PreToolUse and PostToolUse", () => {
    const start = normalizeHook({ ...base, hook_event_name: "SessionStart", source: "startup" }, { now: () => NOW });
    expect(start.events[0]).toMatchObject({ type: "session.start", data: { source: "hook", cwd: "/repo", agent: "startup" } });

    const pre = normalizeHook(
      {
        ...base,
        hook_event_name: "PreToolUse",
        tool_name: "Edit",
        tool_use_id: "toolu_h1",
        tool_input: { file_path: "a.ts", old_string: "1", new_string: "2" },
      },
      { now: () => NOW },
    );
    expect(pre.events.map((event) => event.type)).toEqual(["tool.call", "file.edit"]);

    const post = normalizeHook(
      { ...base, hook_event_name: "PostToolUse", tool_name: "Edit", tool_use_id: "toolu_h1", tool_response: { stdout: "done" } },
      { now: () => NOW },
    );
    expect(post.events[0]).toMatchObject({ type: "tool.result", data: { status: "ok", output: "done" } });
  });

  it("marks failed hooks as errors", () => {
    const result = normalizeHook(
      { ...base, hook_event_name: "PostToolUseFailure", tool_name: "Bash", tool_use_id: "t2", error: "exit 1" },
      { now: () => NOW },
    );
    expect(result.events[0]).toMatchObject({ type: "tool.result", data: { status: "error", error: "exit 1" } });
  });

  it("passes canonical events through and warns on unknown hooks", () => {
    const canonical = createEvent({ sessionId: "ses_hook", type: "prompt", data: { text: "hi", role: "user" } });
    const passed = normalizeHook(canonical, { now: () => NOW });
    expect(passed.events).toHaveLength(1);
    expect(passed.events[0]?.type).toBe("prompt");

    const unknown = normalizeHook({ ...base, hook_event_name: "Mystery" }, { now: () => NOW });
    expect(unknown.events).toEqual([]);
    expect(unknown.warnings[0]).toContain("Mystery");
  });
});

describe("generic adapter and JSONL normalization", () => {
  it("accepts flat canonical-ish records and fills defaults", () => {
    const result = normalizeGeneric(
      [
        { sessionId: "ses_g", type: "session.start", title: "Generic run" },
        { sessionId: "ses_g", type: "prompt", text: "do the thing" },
        { sessionId: "ses_g", type: "tool.call", toolCallId: "t1", name: "Read" },
      ],
      { now: () => NOW },
    );
    expect(result.events).toHaveLength(3);
    expect(result.events[1]).toMatchObject({ type: "prompt", data: { role: "user", text: "do the thing" } });
  });

  it("warns instead of throwing on bad generic records", () => {
    const result = normalizeGeneric([{ sessionId: "s", type: "nope" }, "string"], { now: () => NOW });
    expect(result.events).toEqual([]);
    expect(result.warnings).toHaveLength(2);
  });

  it("merges JSONL parse errors into warnings", () => {
    const text = `${JSON.stringify({ type: "system", subtype: "init", session_id: "ses_x" })}\n{oops`;
    const result = normalizeJsonl(text, { now: () => NOW });
    expect(result.events).toHaveLength(1);
    expect(result.warnings[0]).toContain("line 2");
  });
});
