import { describe, expect, it } from "vitest";
import { diffLines, unifiedPatch } from "../src/diff.ts";

describe("line diff", () => {
  it("returns no hunks for identical text", () => {
    const result = diffLines("a\nb\nc", "a\nb\nc");
    expect(result.hunks).toEqual([]);
    expect(result.patch).toBe("");
    expect(result.additions).toBe(0);
    expect(result.deletions).toBe(0);
  });

  it("normalizes CRLF before comparing", () => {
    expect(diffLines("a\r\nb\r\n", "a\nb\n").hunks).toEqual([]);
  });

  it("reports a simple replacement", () => {
    const result = diffLines("a\nb\nc", "a\nB\nc");
    expect(result.additions).toBe(1);
    expect(result.deletions).toBe(1);
    expect(result.patch).toBe("@@ -1,3 +1,3 @@\n a\n-b\n+B\n c");
    expect(result.hunks[0]?.lines.find((line) => line.kind === "add")?.newLine).toBe(2);
  });

  it("handles insertion into an empty file", () => {
    const result = diffLines("", "x\ny");
    expect(result.hunks[0]).toMatchObject({ oldStart: 0, oldCount: 0, newStart: 1, newCount: 2 });
    expect(result.patch).toBe("@@ -0,0 +1,2 @@\n+x\n+y");
  });

  it("splits distant changes into separate hunks", () => {
    const before = Array.from({ length: 20 }, (_, index) => `line ${index + 1}`).join("\n");
    const after = before
      .replace("line 2", "line two")
      .replace("line 18", "line eighteen");
    const result = diffLines(before, after, 2);
    expect(result.hunks).toHaveLength(2);
    expect(result.additions).toBe(2);
    expect(result.deletions).toBe(2);
  });

  it("generates unified patch headers", () => {
    const patch = unifiedPatch("src/a.ts", "one\ntwo", "one\nthree");
    expect(patch.startsWith("--- a/src/a.ts\n+++ b/src/a.ts\n@@")).toBe(true);
  });
});
