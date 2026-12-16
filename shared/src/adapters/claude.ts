import { isRecord, toJsonValue } from "../json.ts";
import { newSessionId } from "../ids.ts";
import { EventEmitter, capText, contentToText, deriveFileEdit, emitFileEdit, num, parseTimestamp, pickString, str } from "./common.ts";
import type { NormalizeContext, NormalizeResult } from "./common.ts";

interface ClaudeState {
  started: Set<string>;
  toolNames: Map<string, string>;
  toolStarts: Map<string, string>;
  hasUsage: boolean;
  warned: Set<string>;
}

function ensureSession(
  out: EventEmitter,
  state: ClaudeState,
  sessionId: string,
  ts: string,
  meta: { cwd?: string; model?: string },
): void {
  if (state.started.has(sessionId)) return;
  state.started.add(sessionId);
  out.emit(
    sessionId,
    "session.start",
    {
      source: "claude-code",
      cwd: meta.cwd,
      model: meta.model,
      agent: "claude-code",
    },
    { ts },
  );
}

function usageData(usage: Record<string, unknown>, model?: string) {
  return {
    model,
    input: num(usage.input_tokens) ?? 0,
    output: num(usage.output_tokens) ?? 0,
    cacheRead: num(usage.cache_read_input_tokens) ?? 0,
    cacheWrite: num(usage.cache_creation_input_tokens) ?? 0,
  };
}

/**
 * Normalizes Claude Code JSONL / stream-json exports.
 * Handles system init, assistant messages (text, tool_use, usage), user tool
 * results, result records and error records.
 */
export function normalizeClaude(records: unknown[], ctx: NormalizeContext = {}): NormalizeResult {
  const now = ctx.now ?? Date.now;
  const maxText = ctx.maxTextLength ?? 20_000;
  const out = new EventEmitter(now, ctx.maxWarnings);
  const state: ClaudeState = {
    started: new Set<string>(),
    toolNames: new Map<string, string>(),
    toolStarts: new Map<string, string>(),
    hasUsage: false,
    warned: new Set<string>(),
  };
  let fallbackSession = ctx.defaultSessionId ?? newSessionId();

  for (const record of records) {
    if (!isRecord(record)) {
      out.warn("skipped a non-object Claude record");
      continue;
    }
    const ts = parseTimestamp(pickString(record, ["timestamp", "ts", "time", "created_at"]), now);
    const type = str(record.type);
    const message = isRecord(record.message) ? record.message : undefined;

    if (type === "system") {
      if (record.subtype === "init" || message === undefined) {
        const sessionId = str(record.session_id) ?? fallbackSession;
        fallbackSession = sessionId;
        ensureSession(out, state, sessionId, ts, {
          cwd: str(record.cwd),
          model: str(record.model),
        });
      }
      continue;
    }

    if (type === "assistant" && message) {
      const sessionId = str(record.session_id) ?? str(message.session_id) ?? fallbackSession;
      fallbackSession = sessionId;
      const model = str(message.model) ?? str(record.model);
      ensureSession(out, state, sessionId, ts, { model });

      const content = Array.isArray(message.content) ? message.content : [];
      for (const block of content) {
        if (!isRecord(block)) continue;
        const blockType = str(block.type);
        if (blockType === "text") {
          const text = str(block.text);
          if (text) out.emit(sessionId, "prompt", { text: capText(text), role: "assistant" }, { ts });
        } else if (blockType === "tool_use") {
          const toolCallId = str(block.id) ?? `tool_${state.toolNames.size + 1}`;
          const name = str(block.name) ?? "unknown";
          state.toolNames.set(toolCallId, name);
          state.toolStarts.set(toolCallId, ts);
          out.emit(
            sessionId,
            "tool.call",
            { toolCallId, name, input: block.input === undefined ? undefined : toJsonValue(block.input) },
            { ts },
          );
          const edit = deriveFileEdit(name, block.input);
          if (edit) emitFileEdit(out, sessionId, edit, ts);
        }
      }

      const usage = isRecord(message.usage) ? message.usage : undefined;
      if (usage) {
        const data = usageData(usage, model);
        if (data.input + data.output + data.cacheRead + data.cacheWrite > 0) {
          state.hasUsage = true;
          out.emit(sessionId, "token.usage", data, { ts });
        }
      }
      continue;
    }

    if (type === "user" && message) {
      const sessionId = str(record.session_id) ?? str(message.session_id) ?? fallbackSession;
      fallbackSession = sessionId;
      ensureSession(out, state, sessionId, ts, {});
      const content = Array.isArray(message.content) ? message.content : [];
      for (const block of content) {
        if (!isRecord(block)) continue;
        const blockType = str(block.type);
        if (blockType === "tool_result") {
          const toolCallId = str(block.tool_use_id) ?? "unknown";
          const name = state.toolNames.get(toolCallId) ?? "unknown";
          const output = capText(contentToText(block.content), maxText);
          const isError = block.is_error === true;
          const started = state.toolStarts.get(toolCallId);
          const durationMs = started ? Math.max(0, Date.parse(ts) - Date.parse(started)) : undefined;
          out.emit(
            sessionId,
            "tool.result",
            {
              toolCallId,
              name,
              status: isError ? "error" : "ok",
              output: output || undefined,
              error: isError ? output || "tool failed" : undefined,
              durationMs: durationMs && durationMs > 0 ? durationMs : undefined,
            },
            { ts },
          );
        } else if (blockType === "text") {
          const text = str(block.text);
          if (text) out.emit(sessionId, "prompt", { text: capText(text), role: "user" }, { ts });
        }
      }
      continue;
    }

    if (type === "result") {
      const sessionId = str(record.session_id) ?? fallbackSession;
      fallbackSession = sessionId;
      const isError = record.is_error === true || record.subtype === "error";
      if (isError) {
        out.emit(
          sessionId,
          "error",
          { message: str(record.result) ?? "Claude Code reported an error" },
          { ts },
        );
      }
      out.emit(
        sessionId,
        "session.end",
        {
          reason: str(record.subtype) ?? (isError ? "error" : "completed"),
          durationMs: num(record.duration_ms) ?? num(record.duration_api_ms),
        },
        { ts },
      );
      const usage = isRecord(record.usage) ? record.usage : undefined;
      if (usage && !state.hasUsage) {
        const data = usageData(usage, str(record.model));
        if (data.input + data.output + data.cacheRead + data.cacheWrite > 0) {
          out.emit(sessionId, "token.usage", data, { ts });
        }
      }
      continue;
    }

    if (type === "error" || record.is_error === true) {
      const sessionId = str(record.session_id) ?? fallbackSession;
      const message =
        str(record.error) ?? str(record.message) ?? str(record.result) ?? "Claude Code error";
      out.emit(sessionId, "error", { message }, { ts });
      continue;
    }

    const warningKey = type ?? "unknown";
    if (!state.warned.has(warningKey)) {
      state.warned.add(warningKey);
      out.warn(`unsupported Claude record type "${warningKey}"`);
    }
  }

  return out.result("claude-code");
}
