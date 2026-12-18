import { describe, expect, it } from "vitest";
import { createEvent } from "../src/events.ts";
import { renderSessionHtml } from "../src/share.ts";
import type { Aggregates, EventView, ExportBundle, FileChangeView, SessionSummary } from "../src/views.ts";

const TS = "2026-01-02T03:00:00.000Z";

function summary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: "ses_share",
    title: "Fix <script>alert(1)</script>",
    source: "opencode",
    model: "claude-sonnet-4-5",
    cwd: "/repo/<demo>",
    status: "completed",
    startedAt: TS,
    endedAt: "2026-01-02T03:00:10.000Z",
    updatedAt: "2026-01-02T03:00:10.000Z",
    eventCount: 4,
    tokens: { input: 100, output: 50, cacheRead: 10, cacheWrite: 0, reasoning: 5, total: 160 },
    costUsd: 0.01,
    redactionCount: 2,
    fileCount: 1,
    toolCallCount: 1,
    ...overrides,
  };
}

function aggregates(): Aggregates {
  return {
    sessionId: "ses_share",
    tokens: { input: 100, output: 50, cacheRead: 10, cacheWrite: 0, reasoning: 5, total: 160 },
    costUsd: 0.01,
    eventCounts: { prompt: 1 },
    tools: [{ name: "Bash", calls: 1, errors: 0, totalMs: 12, avgMs: 12, maxMs: 12 }],
    files: { changes: 1, files: 1, additions: 1, deletions: 1 },
    redactions: [{ rule: "email", label: "Email address", count: 2 }],
    durationMs: 10_000,
    firstEventAt: TS,
    lastEventAt: "2026-01-02T03:00:10.000Z",
  };
}

function events(): EventView[] {
  return [
    {
      ...createEvent({ id: "evt_1", sessionId: "ses_share", type: "prompt", data: { text: "Fix <b>this</b> & that", role: "user" }, seq: 1, ts: TS }),
      redactionCount: 1,
    },
    {
      ...createEvent({
        id: "evt_2",
        sessionId: "ses_share",
        type: "tool.call",
        data: { toolCallId: "call_1", name: "Bash", input: { command: "echo <dist>" } },
        seq: 2,
        ts: TS,
      }),
      redactionCount: 0,
    },
    {
      ...createEvent({
        id: "evt_3",
        sessionId: "ses_share",
        type: "tool.result",
        data: { toolCallId: "call_1", name: "Bash", status: "ok", output: "tool output text", durationMs: 12 },
        seq: 3,
        ts: TS,
      }),
      redactionCount: 0,
    },
    {
      ...createEvent({
        id: "evt_4",
        sessionId: "ses_share",
        type: "file.edit",
        data: { path: "src/a.ts", change: "modify", patch: "@@ -1 +1 @@\n-old\n+new", additions: 1, deletions: 1 },
        seq: 4,
        ts: TS,
      }),
      redactionCount: 1,
    },
  ];
}

function file(): FileChangeView {
  return {
    id: "fc_1",
    sessionId: "ses_share",
    eventId: "evt_4",
    path: "src/a.ts",
    change: "modify",
    additions: 1,
    deletions: 1,
    patch: "@@ -1 +1 @@\n-old\n+new",
    ts: TS,
  };
}

function bundle(
  overrides: { events?: EventView[]; files?: FileChangeView[]; session?: Partial<SessionSummary>; aggregates?: Partial<Aggregates> } = {},
): ExportBundle {
  return {
    schemaVersion: 1,
    exportedAt: TS,
    session: summary(overrides.session),
    aggregates: { ...aggregates(), ...overrides.aggregates },
    events: overrides.events ?? events(),
    files: overrides.files ?? [file()],
  };
}

describe("HTML export", () => {
  it("renders a complete self-contained page and escapes all content", () => {
    const html = renderSessionHtml(bundle());
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.trimEnd().endsWith("</html>")).toBe(true);
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script");
    expect(html).toContain("/repo/&lt;demo&gt;");
    expect(html).toContain("prefers-color-scheme: light");
    expect(html).toContain("2 secret value(s) were replaced");
    expect(html).toContain('class="diff"');
    expect(html).toContain('<span class="line del">-old</span>');
  });

  it("includes prompt, tool and patch detail by default", () => {
    const html = renderSessionHtml(bundle());
    expect(html).toContain("Prompt text");
    expect(html).toContain("Fix &lt;b&gt;this&lt;/b&gt; &amp; that");
    expect(html).toContain("Tool input");
    expect(html).toContain("echo &lt;dist&gt;");
    expect(html).toContain("Tool output");
    expect(html).toContain("tool output text");
    expect(html.match(/@@ -1 \+1 @@/g)).toHaveLength(1);
  });

  it("trims prompts, tool details and patches on request", () => {
    const html = renderSessionHtml(bundle(), { includePrompts: false, includeToolDetails: false, includePatches: false });
    expect(html).not.toContain("Fix &lt;b&gt;this");
    expect(html).toContain("prompt (text omitted from this export)");
    expect(html).not.toContain("Tool input");
    expect(html).not.toContain("Tool output");
    expect(html).not.toContain("tool output text");
    expect(html).not.toContain("@@ -1 +1 @@");
    expect(html).toContain("Patch omitted from this export.");
  });

  it("handles an empty session", () => {
    const html = renderSessionHtml(
      bundle({
        events: [],
        files: [],
        session: { redactionCount: 0, eventCount: 0, toolCallCount: 0, fileCount: 0 },
        aggregates: { redactions: [], tools: [], files: { changes: 0, files: 0, additions: 0, deletions: 0 } },
      }),
    );
    expect(html).toContain("No events recorded.");
    expect(html).toContain("No file changes recorded.");
    expect(html).toContain("No secrets were redacted in this session.");
    expect(html).not.toContain("secret value(s) were replaced");
  });
});
