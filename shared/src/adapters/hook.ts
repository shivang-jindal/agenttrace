import { isRecord, toJsonValue } from "../json.ts";
import { newId, newSessionId } from "../ids.ts";
import { validateEvent } from "../events.ts";
import { EventEmitter, capText, contentToText, deriveFileEdit, emitFileEdit, parseTimestamp, str } from "./common.ts";
import type { NormalizeContext, NormalizeResult } from "./common.ts";

function toolResponseText(response: unknown): string {
  if (typeof response === "string") return response;
  if (isRecord(response)) {
    const parts: string[] = [];
    for (const key of ["stdout", "stderr", "output", "content", "error", "message"]) {
      const value = response[key];
      if (typeof value === "string" && value.length > 0) parts.push(value);
    }
    if (parts.length > 0) return parts.join("\n");
  }
  return contentToText(response);
}

/**
 * Normalizes a single agent hook payload (Claude Code-style hook names, plus
 * generic `event`/`type` fields). Hook payloads are untrusted input: callers
 * should redact before persisting.
 */
export function normalizeHook(payload: unknown, ctx: NormalizeContext = {}): NormalizeResult {
  const now = ctx.now ?? Date.now;
  const out = new EventEmitter(now, ctx.maxWarnings);

  if (!isRecord(payload)) {
    out.warn("hook payload is not a JSON object");
    return out.result("hook");
  }

  const canonical = validateEvent(payload);
  if (canonical.ok) {
    out.accept(canonical.value);
    return out.result("hook");
  }

  const sessionId = str(payload.session_id) ?? str(payload.sessionId) ?? ctx.defaultSessionId ?? newSessionId();
  const ts = parseTimestamp(payload.timestamp ?? payload.ts ?? payload.time, now);
  const eventName = str(payload.hook_event_name) ?? str(payload.event) ?? str(payload.type) ?? "";
  const toolName = str(payload.tool_name) ?? str(payload.toolName) ?? "unknown";
  const toolInput = payload.tool_input ?? payload.toolInput;
  const toolCallId =
    str(payload.tool_use_id) ?? str(payload.toolUseId) ?? str(payload.tool_call_id) ?? newId("tool");
  const cwd = str(payload.cwd);
  const model = str(payload.model);
  const maxText = ctx.maxTextLength ?? 20_000;

  switch (eventName) {
    case "SessionStart":
      out.emit(
        sessionId,
        "session.start",
        {
          source: "hook",
          cwd,
          model,
          title: str(payload.session_title),
          agent: str(payload.source) ?? str(payload.agent),
        },
        { ts },
      );
      break;

    case "UserPromptSubmit": {
      const text = str(payload.prompt) ?? str(payload.user_prompt) ?? "";
      out.emit(sessionId, "prompt", { text: capText(text), role: "user" }, { ts });
      break;
    }

    case "PreToolUse": {
      out.emit(
        sessionId,
        "tool.call",
        {
          toolCallId,
          name: toolName,
          input: toolInput === undefined ? undefined : toJsonValue(toolInput),
        },
        { ts },
      );
      const edit = deriveFileEdit(toolName, toolInput);
      if (edit) emitFileEdit(out, sessionId, edit, ts);
      break;
    }

    case "PostToolUse":
    case "PostToolUseFailure": {
      const response = payload.tool_response ?? payload.toolResponse ?? payload.error;
      const failed =
        eventName === "PostToolUseFailure" ||
        payload.error !== undefined ||
        (isRecord(response) && (response.is_error === true || response.error !== undefined));
      const output = capText(toolResponseText(response), maxText);
      out.emit(
        sessionId,
        "tool.result",
        {
          toolCallId,
          name: toolName,
          status: failed ? "error" : "ok",
          output: output || undefined,
          error: failed ? output || "tool failed" : undefined,
        },
        { ts },
      );
      break;
    }

    case "Stop":
    case "SubagentStop":
      out.emit(sessionId, "session.end", { reason: eventName === "Stop" ? "stop" : "subagent-stop" }, { ts });
      break;

    case "SessionEnd":
      out.emit(sessionId, "session.end", { reason: str(payload.reason) ?? "session-end" }, { ts });
      break;

    case "Notification": {
      const message = str(payload.message) ?? str(payload.notification_type) ?? "agent notification";
      out.emit(sessionId, "prompt", { text: capText(message), role: "system" }, { ts });
      break;
    }

    case "PreCompact":
      out.emit(sessionId, "prompt", { text: "context compaction started", role: "system" }, { ts });
      break;

    case "Error": {
      const message = str(payload.error) ?? str(payload.message) ?? "agent hook error";
      out.emit(sessionId, "error", { message }, { ts });
      break;
    }

    default:
      out.warn(`unsupported hook event "${eventName || "unknown"}"`);
  }

  return out.result("hook");
}
