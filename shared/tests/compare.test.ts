import { describe, expect, it } from "vitest";
import { compareSessions, metricDelta, renderComparisonJson, renderComparisonMarkdown } from "../src/compare.ts";
import type { ComparisonInput } from "../src/compare.ts";
import type { Aggregates, FileChangeView, SessionSummary } from "../src/views.ts";

function summary(id: string, overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    title: `Session ${id}`,
    source: "opencode",
    model: "claude-sonnet-4-5",
    cwd: "/repo/demo",
    status: "completed",
    startedAt: "2026-01-02T03:00:00.000Z",
    endedAt: "2026-01-02T03:00:06.000Z",
    updatedAt: "2026-01-02T03:00:06.000Z",
    eventCount: 10,
    tokens: { input: 1000, output: 500, cacheRead: 200, cacheWrite: 0, reasoning: 100, total: 1700 },
    costUsd: 0.01,
    redactionCount: 2,
    fileCount: 2,
    toolCallCount: 3,
    ...overrides,
  };
}

function aggregates(overrides: Partial<Aggregates> = {}): Aggregates {
  return {
    sessionId: "ses_a",
    tokens: { input: 1000, output: 500, cacheRead: 200, cacheWrite: 0, reasoning: 100, total: 1700 },
    costUsd: 0.01,
    eventCounts: { prompt: 1 },
    tools: [
      { name: "Bash", calls: 2, errors: 0, totalMs: 500, avgMs: 250, maxMs: 300 },
      { name: "Edit", calls: 1, errors: 1, totalMs: 100, avgMs: 100, maxMs: 100 },
    ],
    files: { changes: 2, files: 2, additions: 10, deletions: 4 },
    redactions: [],
    durationMs: 6000,
    firstEventAt: "2026-01-02T03:00:00.000Z",
    lastEventAt: "2026-01-02T03:00:06.000Z",
    ...overrides,
  };
}

function file(path: string, additions: number, deletions: number): FileChangeView {
  return {
    id: `fc_${path}_${additions}`,
    sessionId: "ses_a",
    eventId: "evt_1",
    path,
    change: "modify",
    additions,
    deletions,
    patch: null,
    ts: "2026-01-02T03:00:01.000Z",
  };
}

function input(id: string, overrides: { session?: Partial<SessionSummary>; aggregates?: Partial<Aggregates>; files?: FileChangeView[] } = {}): ComparisonInput {
  return {
    session: summary(id, overrides.session),
    aggregates: aggregates(overrides.aggregates),
    files: overrides.files ?? [],
  };
}

describe("session comparison", () => {
  it("computes metric deltas and percentages", () => {
    expect(metricDelta(10, 15)).toEqual({ a: 10, b: 15, delta: 5, pct: 0.5 });
    expect(metricDelta(10, 5)).toMatchObject({ delta: -5, pct: -0.5 });
    expect(metricDelta(0, 0)).toEqual({ a: 0, b: 0, delta: 0, pct: 0 });
    expect(metricDelta(0, 3).pct).toBeNull();
  });

  it("compares summaries, tokens and durations", () => {
    const comparison = compareSessions(
      input("ses_a"),
      input("ses_b", {
        session: {
          eventCount: 20,
          toolCallCount: 5,
          fileCount: 3,
          redactionCount: 0,
          costUsd: 0.03,
          tokens: { input: 2000, output: 1000, cacheRead: 0, cacheWrite: 50, reasoning: 0, total: 3050 },
        },
        aggregates: { durationMs: 12000 },
      }),
    );
    expect(comparison.schema).toBe("agenttrace/compare/v1");
    expect(comparison.a.id).toBe("ses_a");
    expect(comparison.metrics.events).toMatchObject({ a: 10, b: 20, delta: 10, pct: 1 });
    expect(comparison.metrics.costUsd.delta).toBeCloseTo(0.02, 8);
    expect(comparison.metrics.durationMs).toMatchObject({ a: 6000, b: 12000, delta: 6000 });
    expect(comparison.tokens.input).toMatchObject({ a: 1000, b: 2000, delta: 1000 });
    expect(comparison.tokens.cacheWrite).toMatchObject({ a: 0, b: 50, pct: null });
  });

  it("unions tools and ranks by absolute time difference", () => {
    const comparison = compareSessions(
      input("ses_a"),
      input("ses_b", {
        aggregates: {
          tools: [
            { name: "Bash", calls: 1, errors: 0, totalMs: 3000, avgMs: 3000, maxMs: 3000 },
            { name: "Grep", calls: 4, errors: 2, totalMs: 40, avgMs: 10, maxMs: 20 },
          ],
        },
      }),
    );
    expect(comparison.tools.map((tool) => tool.name)).toEqual(["Bash", "Edit", "Grep"]);
    expect(comparison.tools[0]).toMatchObject({
      name: "Bash",
      a: { calls: 2, totalMs: 500 },
      b: { calls: 1, totalMs: 3000 },
      calls: { a: 2, b: 1, delta: -1 },
      totalMs: { a: 500, b: 3000, delta: 2500 },
    });
    expect(comparison.tools[2]?.a).toMatchObject({ calls: 0, errors: 0 });
  });

  it("classifies files as shared, only A or only B", () => {
    const comparison = compareSessions(
      input("ses_a", { files: [file("src/both.ts", 5, 1), file("src/only-a.ts", 2, 0)] }),
      input("ses_b", { files: [file("src/both.ts", 2, 3), file("src/only-b.ts", 9, 4)] }),
    );
    expect(comparison.files).toEqual([
      { path: "src/both.ts", status: "both", aChanges: 1, bChanges: 1, additions: metricDelta(5, 2), deletions: metricDelta(1, 3) },
      { path: "src/only-a.ts", status: "only-a", aChanges: 1, bChanges: 0, additions: metricDelta(2, 0), deletions: metricDelta(0, 0) },
      { path: "src/only-b.ts", status: "only-b", aChanges: 0, bChanges: 1, additions: metricDelta(0, 9), deletions: metricDelta(0, 4) },
    ]);
  });

  it("renders a Markdown report with sections, signs and escaping", () => {
    const comparison = compareSessions(
      input("ses_a", { session: { title: "Fix | parser" }, files: [file("src/a.ts", 1, 1)] }),
      input("ses_b", { session: { title: "New\nfeature", costUsd: 0.02 }, files: [file("src/b.ts", 3, 0)] }),
    );
    const markdown = renderComparisonMarkdown(comparison);
    expect(markdown).toContain("# Session comparison");
    expect(markdown).toContain("Fix \\| parser");
    expect(markdown).toContain("New feature");
    expect(markdown).toContain("## Tokens");
    expect(markdown).toContain("## Tools");
    expect(markdown).toContain("### Only in A");
    expect(markdown).toContain("### Only in B");
    expect(markdown).toContain("| Cost estimate | $0.01 | $0.02 | +$0.01 (+100.0%) |");
    expect(markdown).toContain("src/a.ts");

    const empty = renderComparisonMarkdown(compareSessions(input("x"), input("y")));
    expect(empty).toContain("_No file changes in either session._");

    const json = JSON.parse(renderComparisonJson(comparison)) as { schema: string; a: { id: string } };
    expect(json).toMatchObject({ schema: "agenttrace/compare/v1", a: { id: "ses_a" } });
  });
});
