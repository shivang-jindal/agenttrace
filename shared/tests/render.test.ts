import { describe, expect, it } from "vitest";
import type { ExportBundle } from "../src/views.ts";
import { renderSessionJson, renderSessionMarkdown } from "../src/render.ts";

function bundle(overrides: Partial<ExportBundle> = {}): ExportBundle {
  return {
    schemaVersion: 1,
    exportedAt: "2026-01-02T03:00:00.000Z",
    session: {
      id: "ses_demo",
      title: "Demo session",
      source: "opencode",
      model: "claude-sonnet-4-5",
      cwd: "/repo/demo",
      status: "completed",
      startedAt: "2026-01-02T03:00:00.000Z",
      endedAt: "2026-01-02T03:00:06.000Z",
      updatedAt: "2026-01-02T03:00:06.000Z",
      eventCount: 3,
      tokens: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 1500 },
      costUsd: 0.0105,
      redactionCount: 3,
      fileCount: 0,
      toolCallCount: 0,
    },
    aggregates: {
      sessionId: "ses_demo",
      tokens: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 1500 },
      costUsd: 0.0105,
      eventCounts: { prompt: 1 },
      tools: [],
      files: { changes: 0, files: 0, additions: 0, deletions: 0 },
      redactions: [
        { rule: "email", label: "Email address", count: 2 },
        { rule: "github-token", label: "GitHub token", count: 1 },
      ],
      durationMs: 6000,
      firstEventAt: "2026-01-02T03:00:00.000Z",
      lastEventAt: "2026-01-02T03:00:06.000Z",
    },
    events: [],
    files: [],
    ...overrides,
  };
}

describe("markdown export", () => {
  it("renders a redaction table with rule labels and a total", () => {
    const markdown = renderSessionMarkdown(bundle());
    expect(markdown).toContain("## Redactions");
    expect(markdown).toContain("| email | Email address | 2 |");
    expect(markdown).toContain("| github-token | GitHub token | 1 |");
    expect(markdown).toContain("Total: 3 value(s) replaced before storage.");
  });

  it("explains a redaction total that has no rule details", () => {
    const base = bundle();
    const markdown = renderSessionMarkdown(
      bundle({ aggregates: { ...base.aggregates, redactions: [] } }),
    );
    expect(markdown).toContain("predates per-rule redaction details");
  });

  it("says so when nothing was redacted", () => {
    const base = bundle();
    const markdown = renderSessionMarkdown(
      bundle({
        session: { ...base.session, redactionCount: 0 },
        aggregates: { ...base.aggregates, redactions: [] },
      }),
    );
    expect(markdown).toContain("No secrets were redacted in this session.");
  });

  it("escapes pipes in table cells and renders empty sections", () => {
    const base = bundle();
    const markdown = renderSessionMarkdown(
      bundle({
        session: { ...base.session, title: "Odd | title", model: null },
        aggregates: {
          ...base.aggregates,
          redactions: [{ rule: "weird|rule", label: "A | B", count: 1 }],
        },
      }),
    );
    expect(markdown).toContain("# Odd | title");
    expect(markdown).toContain("| weird\\|rule | A \\| B | 1 |");
    expect(markdown).toContain("_No tool calls recorded._");
    expect(markdown).toContain("_No file changes recorded._");
    expect(markdown).toContain("_No events recorded._");
  });

  it("renders a JSON bundle round-trippable", () => {
    const input = bundle();
    expect(JSON.parse(renderSessionJson(input))).toEqual(input);
  });
});
