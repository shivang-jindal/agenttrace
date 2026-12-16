import { isRecord, toJsonValue } from "../json.ts";
import { newId, newSessionId } from "../ids.ts";
import type { TokenUsageData } from "../events.ts";
import {
  EventEmitter,
  capText,
  contentToText,
  deriveFileEdit,
  emitFileEdit,
  num,
  parseTimestamp,
  pickString,
  str,
} from "./common.ts";
import type { NormalizeContext, NormalizeResult } from "./common.ts";

interface Usage {
  model?: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  costUsd?: number;
}

interface ToolTrack {
  name: string;
  ts: string;
}

interface UsageEntry {
  usage: Usage;
  ts: string;
  sessionId: string;
}

function modelOf(record: Record<string, unknown> | undefined): string | undefined {
  if (!record) return undefined;
  const direct = str(record.modelID) ?? str(record.modelId) ?? str(record.model);
  if (direct) return direct;
  if (isRecord(record.model)) return str(record.model.id) ?? str(record.model.name);
  return undefined;
}

function usageOf(tokens: unknown, model?: string, cost?: number): Usage | null {
  if (!isRecord(tokens)) return null;
  const cache = isRecord(tokens.cache) ? tokens.cache : undefined;
  const usage: Usage = {
    model,
    input: num(tokens.input) ?? 0,
    output: num(tokens.output) ?? 0,
    cacheRead: num(cache?.read) ?? num(tokens.cacheRead) ?? 0,
    cacheWrite: num(cache?.write) ?? num(tokens.cacheWrite) ?? 0,
    reasoning: num(tokens.reasoning) ?? 0,
  };
  if (usage.input + usage.output + usage.cacheRead + usage.cacheWrite + usage.reasoning === 0) return null;
  if (cost !== undefined) usage.costUsd = cost;
  return usage;
}

function emitUsage(out: EventEmitter, entry: UsageEntry): void {
  const data: TokenUsageData = {
    model: entry.usage.model,
    input: entry.usage.input,
    output: entry.usage.output,
    cacheRead: entry.usage.cacheRead,
    cacheWrite: entry.usage.cacheWrite,
    reasoning: entry.usage.reasoning,
    costUsd: entry.usage.costUsd,
  };
  out.emit(entry.sessionId, "token.usage", data, { ts: entry.ts });
}

function roleOf(value: string | undefined): "user" | "assistant" | "system" {
  return value === "user" || value === "system" ? value : "assistant";
}

/**
 * Normalizes OpenCode-style event streams (`session.*`, `message.updated`,
 * `message.part.updated`). Streaming text and cumulative token updates are
 * coalesced so a single message is not counted many times.
 */
export function normalizeOpencode(records: unknown[], ctx: NormalizeContext = {}): NormalizeResult {
  const now = ctx.now ?? Date.now;
  const maxText = ctx.maxTextLength ?? 20_000;
  const out = new EventEmitter(now, ctx.maxWarnings);
  const started = new Set<string>();
  const messageRoles = new Map<string, string>();
  const messageUsage = new Map<string, UsageEntry>();
  const stepUsage = new Map<string, UsageEntry>();
  const toolCalls = new Map<string, ToolTrack>();
  const completedTools = new Set<string>();
  const textParts = new Map<string, { text: string; ts: string; sessionId: string; role: string }>();
  const warned = new Set<string>();
  let fallbackSession = ctx.defaultSessionId ?? newSessionId();

  const flushPending = (): void => {
    for (const entry of textParts.values()) {
      out.emit(entry.sessionId, "prompt", { text: capText(entry.text), role: roleOf(entry.role) }, { ts: entry.ts });
    }
    textParts.clear();
    const usageEntries = messageUsage.size > 0 ? messageUsage : stepUsage;
    for (const entry of usageEntries.values()) emitUsage(out, entry);
    usageEntries.clear();
  };

  const ensureSession = (
    sessionId: string,
    ts: string,
    info?: Record<string, unknown>,
  ): void => {
    if (started.has(sessionId)) return;
    started.add(sessionId);
    out.emit(
      sessionId,
      "session.start",
      {
        source: "opencode",
        cwd: info ? (str(info.directory) ?? str(info.path)) : undefined,
        title: info ? str(info.title) : undefined,
        model: info ? modelOf(info) : undefined,
        agent: info ? str(info.agent) : undefined,
      },
      { ts },
    );
  };

  const handlePart = (part: Record<string, unknown>, info: Record<string, unknown> | undefined, sessionId: string): void => {
    const partType = str(part.type);
    const partTs = parseTimestamp(
      isRecord(part.time) ? (part.time.start ?? part.time.end) : part.time,
      now,
    );
    const sid = str(part.sessionID) ?? sessionId;

    if (partType === "text") {
      const text = str(part.text);
      if (!text) return;
      const messageId = str(part.messageID) ?? str(part.messageId);
      const role = roleOf(messageId ? messageRoles.get(messageId) : undefined);
      const key = str(part.id) ?? `${sid}:text:${textParts.size}`;
      const time = isRecord(part.time) ? part.time : undefined;
      textParts.set(key, { text, ts: partTs, sessionId: sid, role });
      if (time && time.end !== undefined) {
        textParts.delete(key);
        out.emit(sid, "prompt", { text: capText(text), role }, { ts: partTs });
      }
      return;
    }

    if (partType === "tool") {
      const state = isRecord(part.state) ? part.state : {};
      const callID = str(part.callID) ?? str(part.callId) ?? str(part.id) ?? newId("tool");
      const name = str(part.tool) ?? str(part.name) ?? "unknown";
      const input = state.input ?? part.input;
      let track = toolCalls.get(callID);
      if (!track) {
        track = { name, ts: partTs };
        toolCalls.set(callID, track);
        out.emit(
          sid,
          "tool.call",
          { toolCallId: callID, name, input: input === undefined ? undefined : toJsonValue(input) },
          { ts: partTs },
        );
      }

      const status = str(state.status);
      if ((status === "completed" || status === "error") && !completedTools.has(callID)) {
        completedTools.add(callID);
        const time = isRecord(state.time) ? state.time : undefined;
        const fallbackStart = Date.parse(track.ts);
        const start = num(time?.start) ?? (Number.isFinite(fallbackStart) ? fallbackStart : undefined);
        const end = num(time?.end);
        const durationMs = start !== undefined && end !== undefined && end >= start ? end - start : undefined;
        const resultTs = end !== undefined ? parseTimestamp(end, now) : partTs;
        const output = capText(contentToText(state.output ?? state.metadata ?? ""), maxText);
        out.emit(
          sid,
          "tool.result",
          {
            toolCallId: callID,
            name,
            status: status === "error" ? "error" : "ok",
            output: output || undefined,
            error: status === "error" ? output || "tool failed" : undefined,
            durationMs,
          },
          { ts: resultTs },
        );
        const edit = deriveFileEdit(name, input);
        if (edit) emitFileEdit(out, sid, edit, resultTs);
      }
      return;
    }

    if (partType === "step-finish") {
      const usage = usageOf(part.tokens, modelOf(info), num(part.cost));
      if (usage) {
        const key = str(part.id) ?? newId("step");
        stepUsage.set(key, { usage, ts: partTs, sessionId: sid });
      }
      return;
    }

    if (partType === "patch" && !warned.has("patch")) {
      warned.add("patch");
      out.warn("patch parts carry file names but no diff text; no file edit was imported from them");
    }
  };

  for (const record of records) {
    if (!isRecord(record)) {
      out.warn("skipped a non-object OpenCode record");
      continue;
    }
    const props = isRecord(record.properties) ? record.properties : {};
    const info = isRecord(props.info) ? props.info : undefined;
    const part = isRecord(props.part) ? props.part : undefined;
    const type = str(record.type) ?? "";
    let sessionId =
      str(record.sessionID) ??
      str(record.session_id) ??
      str(props.sessionID) ??
      str(info?.sessionID) ??
      str(part?.sessionID) ??
      fallbackSession;
    if (type.startsWith("session.") && info) sessionId = str(info.id) ?? sessionId;
    fallbackSession = sessionId;

    const timeValue = isRecord(info?.time)
      ? (info.time.created ?? info.time.updated)
      : info?.time;
    const ts = parseTimestamp(
      pickString(record, ["timestamp", "ts", "time"]) ?? timeValue,
      now,
    );

    ensureSession(sessionId, ts, type.startsWith("session.") ? info : undefined);

    if (type === "session.created" || type === "session.updated") continue;

    if (type === "session.idle") {
      flushPending();
      out.emit(sessionId, "session.end", { reason: "idle" }, { ts });
      continue;
    }

    if (type === "session.deleted") {
      flushPending();
      out.emit(sessionId, "session.end", { reason: "deleted" }, { ts });
      continue;
    }

    if (type === "session.error") {
      const error = isRecord(props.error) ? props.error : undefined;
      out.emit(
        sessionId,
        "error",
        {
          message: str(error?.message) ?? str(error?.name) ?? "OpenCode session error",
          code: str(error?.name),
        },
        { ts },
      );
      continue;
    }

    if (type === "message.updated" && info) {
      const messageId = str(info.id) ?? newId("msg");
      const role = str(info.role);
      if (role) messageRoles.set(messageId, role);
      const usage = usageOf(info.tokens, modelOf(info), num(info.cost));
      if (usage) {
        messageUsage.set(messageId, { usage, ts, sessionId });
      }
      const error = isRecord(info.error) ? info.error : undefined;
      if (error) {
        out.emit(
          sessionId,
          "error",
          { message: str(error.message) ?? str(error.name) ?? "message error", code: str(error.name) },
          { ts },
        );
      }
      continue;
    }

    if (part) {
      handlePart(part, info, sessionId);
      continue;
    }

    // Some exports write bare part objects instead of wrapping them.
    if (["text", "tool", "step-finish", "patch", "reasoning"].includes(type)) {
      handlePart(record, info, sessionId);
      continue;
    }

    if (!["message.part.updated", "message.part.removed", "permission.updated", "permission.replied", "file.edited"].includes(type)) {
      if (!warned.has(type)) {
        warned.add(type);
        out.warn(`unsupported OpenCode record type "${type || "unknown"}"`);
      }
    }
  }

  flushPending();

  return out.result("opencode");
}
