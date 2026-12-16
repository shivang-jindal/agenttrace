import { diffLines } from "../diff.ts";
import { createEvent } from "../events.ts";
import type { Actor, EventDataMap, EventMeta, EventType, FileEditData, Source, TraceEvent } from "../events.ts";
import { isRecord, stringify } from "../json.ts";

export interface NormalizeContext {
  now?: () => number;
  maxWarnings?: number;
  defaultSessionId?: string;
  /** Cap stored prompt/tool text. Defaults to 20k characters. */
  maxTextLength?: number;
}

export interface NormalizeResult {
  source: Source;
  events: TraceEvent[];
  warnings: string[];
  sessions: string[];
}

export class EventEmitter {
  readonly events: TraceEvent[] = [];
  readonly warnings: string[] = [];
  private readonly seq = new Map<string, number>();
  private readonly now: () => number;
  private readonly maxWarnings: number;

  constructor(now: () => number, maxWarnings = 25) {
    this.now = now;
    this.maxWarnings = maxWarnings;
  }

  nextSeq(sessionId: string): number {
    const next = (this.seq.get(sessionId) ?? 0) + 1;
    this.seq.set(sessionId, next);
    return next;
  }

  emit<K extends EventType>(
    sessionId: string,
    type: K,
    data: EventDataMap[K],
    options: { ts?: string; actor?: Actor; meta?: EventMeta } = {},
  ): void {
    const event = createEvent({
      sessionId,
      type,
      data,
      seq: this.nextSeq(sessionId),
      ts: options.ts ?? new Date(this.now()).toISOString(),
      actor: options.actor,
      meta: options.meta,
    });
    this.events.push(event as TraceEvent);
  }

  /** Accept an already-validated event, keeping its id and metadata but re-sequencing it. */
  accept(event: TraceEvent): void {
    this.events.push({ ...event, seq: this.nextSeq(event.sessionId) } as TraceEvent);
  }

  warn(message: string): void {
    if (this.warnings.length < this.maxWarnings) this.warnings.push(message);
    else if (this.warnings.length === this.maxWarnings) this.warnings.push("… more warnings suppressed");
  }

  result(source: Source): NormalizeResult {
    const sessions = [...new Set(this.events.map((event) => event.sessionId))];
    return { source, events: this.events, warnings: this.warnings, sessions };
  }
}

export function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = str(record[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

export function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = num(record[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

export function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map(contentToText).filter((part) => part.length > 0).join("\n");
  }
  if (isRecord(content)) {
    if (typeof content.text === "string") return content.text;
    if (typeof content.content === "string") return content.content;
    if (Array.isArray(content.content)) return contentToText(content.content);
    return stringify(content);
  }
  if (content === null || content === undefined) return "";
  return String(content);
}

export function capText(text: string, max = 20_000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n… [truncated ${text.length - max} characters]`;
}

export function parseTimestamp(value: unknown, now: () => number): string {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString();
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 10_000_000_000 ? value * 1_000 : value;
    return new Date(ms).toISOString();
  }
  return new Date(now()).toISOString();
}

export interface DerivedFileEdit {
  path: string;
  change: "add" | "modify" | "delete";
  patch?: string;
  additions: number;
  deletions: number;
}

export function emitFileEdit(emitter: EventEmitter, sessionId: string, edit: DerivedFileEdit, ts: string): void {
  const data: FileEditData = {
    path: edit.path,
    change: edit.change,
    additions: edit.additions,
    deletions: edit.deletions,
  };
  if (edit.patch) data.patch = edit.patch;
  emitter.emit(sessionId, "file.edit", data, { ts });
}

function countPatchLines(patch: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions += 1;
    else if (line.startsWith("-") && !line.startsWith("---")) deletions += 1;
  }
  return { additions, deletions };
}

/**
 * Best-effort file change extraction from a tool call. The change kind is
 * inferred from the tool name, since most logs do not say whether a file
 * existed before the call.
 */
export function deriveFileEdit(toolName: string, input: unknown): DerivedFileEdit | null {
  if (!isRecord(input)) return null;
  const path = pickString(input, ["file_path", "filePath", "path", "filename", "file"]);
  if (!path) return null;
  const name = toolName.toLowerCase();

  if (name === "multiedit" && Array.isArray(input.edits)) {
    let additions = 0;
    let deletions = 0;
    const patches: string[] = [];
    for (const edit of input.edits) {
      if (!isRecord(edit)) continue;
      const before = pickString(edit, ["old_string", "oldString", "old"]) ?? "";
      const after = pickString(edit, ["new_string", "newString", "new"]) ?? "";
      const diff = diffLines(before, after);
      additions += diff.additions;
      deletions += diff.deletions;
      if (diff.patch) patches.push(diff.patch);
    }
    return { path, change: "modify", patch: patches.join("\n"), additions, deletions };
  }

  if (/^(edit|str_replace|str_replace_editor|patch|apply_patch)$/.test(name)) {
    const before = pickString(input, ["old_string", "oldString", "old", "before"]);
    const after = pickString(input, ["new_string", "newString", "new", "after"]);
    if (after !== undefined) {
      const diff = diffLines(before ?? "", after);
      return { path, change: "modify", patch: diff.patch, additions: diff.additions, deletions: diff.deletions };
    }
    const rawPatch = pickString(input, ["patch", "diff"]);
    if (rawPatch) {
      const counts = countPatchLines(rawPatch);
      return { path, change: "modify", patch: rawPatch, ...counts };
    }
    return { path, change: "modify", additions: 0, deletions: 0 };
  }

  if (/^(write|create|notebookedit|create_file)$/.test(name)) {
    const content = pickString(input, ["content", "new_string", "newSource", "code", "text"]);
    if (content === undefined) return null;
    const diff = diffLines("", content);
    return { path, change: "add", patch: diff.patch, additions: diff.additions, deletions: diff.deletions };
  }

  if (/(delete|remove)$/.test(name)) {
    return { path, change: "delete", additions: 0, deletions: 0 };
  }

  return null;
}
