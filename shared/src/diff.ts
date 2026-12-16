export interface DiffLine {
  kind: "add" | "del" | "ctx";
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface DiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: DiffLine[];
}

export interface DiffResult {
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
  patch: string;
  /** True when the LCS table was too large and a replace-all fallback was used. */
  truncated: boolean;
}

interface Op {
  kind: "equal" | "insert" | "delete";
  text: string;
}

const MAX_LCS_CELLS = 2_000_000;

function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (normalized === "") return [];
  const lines = normalized.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function diffOps(a: string[], b: string[]): { ops: Op[]; truncated: boolean } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;

  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const ops: Op[] = [];
  for (let i = 0; i < start; i += 1) ops.push({ kind: "equal", text: a[i]! });

  let truncated = false;
  if (midA.length * midB.length > MAX_LCS_CELLS) {
    truncated = true;
    for (const line of midA) ops.push({ kind: "delete", text: line });
    for (const line of midB) ops.push({ kind: "insert", text: line });
  } else {
    const n = midA.length;
    const m = midB.length;
    const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i]![j] = midA[i] === midB[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        ops.push({ kind: "equal", text: midA[i]! });
        i += 1;
        j += 1;
      } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
        ops.push({ kind: "delete", text: midA[i]! });
        i += 1;
      } else {
        ops.push({ kind: "insert", text: midB[j]! });
        j += 1;
      }
    }
    while (i < n) {
      ops.push({ kind: "delete", text: midA[i]! });
      i += 1;
    }
    while (j < m) {
      ops.push({ kind: "insert", text: midB[j]! });
      j += 1;
    }
  }

  for (let i = endA; i < a.length; i += 1) ops.push({ kind: "equal", text: a[i]! });
  return { ops, truncated };
}

function annotate(ops: Op[]): DiffLine[] {
  let oldLine = 1;
  let newLine = 1;
  return ops.map((op) => {
    if (op.kind === "equal") {
      const line: DiffLine = { kind: "ctx", text: op.text, oldLine, newLine };
      oldLine += 1;
      newLine += 1;
      return line;
    }
    if (op.kind === "delete") {
      const line: DiffLine = { kind: "del", text: op.text, oldLine, newLine: null };
      oldLine += 1;
      return line;
    }
    const line: DiffLine = { kind: "add", text: op.text, oldLine: null, newLine };
    newLine += 1;
    return line;
  });
}

function buildHunks(lines: DiffLine[], context: number): DiffHunk[] {
  const changed = lines
    .map((line, index) => (line.kind === "ctx" ? -1 : index))
    .filter((index) => index >= 0);

  if (changed.length === 0) return [];

  const ranges: Array<[number, number]> = [];
  for (const index of changed) {
    const start = Math.max(0, index - context);
    const end = Math.min(lines.length, index + context + 1);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }

  return ranges.map(([start, end]) => {
    const slice = lines.slice(start, end);
    const oldLines = slice.filter((line) => line.oldLine !== null);
    const newLines = slice.filter((line) => line.newLine !== null);
    return {
      oldStart: oldLines[0]?.oldLine ?? 0,
      oldCount: oldLines.length,
      newStart: newLines[0]?.newLine ?? 0,
      newCount: newLines.length,
      lines: slice,
    };
  });
}

function renderPatch(hunks: DiffHunk[]): string {
  const out: string[] = [];
  for (const hunk of hunks) {
    out.push(`@@ -${hunk.oldStart},${hunk.oldCount} +${hunk.newStart},${hunk.newCount} @@`);
    for (const line of hunk.lines) {
      const prefix = line.kind === "add" ? "+" : line.kind === "del" ? "-" : " ";
      out.push(`${prefix}${line.text}`);
    }
  }
  return out.join("\n");
}

export function diffLines(before: string, after: string, context = 3): DiffResult {
  const a = splitLines(before);
  const b = splitLines(after);
  const { ops, truncated } = diffOps(a, b);
  const lines = annotate(ops);
  const hunks = buildHunks(lines, Math.max(0, context));
  let additions = 0;
  let deletions = 0;
  for (const line of lines) {
    if (line.kind === "add") additions += 1;
    else if (line.kind === "del") deletions += 1;
  }
  return { hunks, additions, deletions, patch: renderPatch(hunks), truncated };
}

export function unifiedPatch(path: string, before: string, after: string, context = 3): string {
  const diff = diffLines(before, after, context);
  if (diff.hunks.length === 0) return "";
  return [`--- a/${path}`, `+++ b/${path}`, diff.patch].join("\n");
}
