import {
  basename,
  estimateCostUsd,
  mergeRedactionHits,
  newFileChangeId,
  newSpanId,
  redactDeep,
  truncate,
  validateEvent,
} from "@agenttrace/shared";
import type { IngestResult, ModelPrice, TraceEvent } from "@agenttrace/shared";
import { get, all, run, withTransaction } from "../db.ts";
import type { Db } from "../db.ts";

export interface IngestOptions {
  /** Safety valve for accidental giant payloads. */
  maxEvents?: number;
  /** Extra model price rules, matched before the built-in table. */
  pricing?: ModelPrice[];
}

const MAX_WARNINGS = 25;

/**
 * Validate, redact and persist canonical events. Sequence numbers are
 * assigned by the database, so re-imported logs can never collide with
 * existing events. All writes for a batch happen in one transaction.
 */
export function ingestEvents(db: Db, inputs: unknown[], options: IngestOptions = {}): IngestResult {
  if (!Array.isArray(inputs)) throw new TypeError("ingestEvents expects an array of events");
  const maxEvents = options.maxEvents ?? 100_000;
  if (inputs.length > maxEvents) throw new RangeError(`too many events in one batch (${inputs.length} > ${maxEvents})`);

  const warnings: string[] = [];
  const sessions = new Set<string>();
  let ingested = 0;
  let skipped = 0;
  let redactions = 0;
  const redactionRules = new Map<string, { rule: string; label: string; count: number }>();

  const warn = (message: string): void => {
    if (warnings.length < MAX_WARNINGS) warnings.push(message);
    else if (warnings.length === MAX_WARNINGS) warnings.push("… more warnings suppressed");
  };

  const modelCache = new Map<string, string | null>();
  const modelFor = (sessionId: string): string | undefined => {
    if (!modelCache.has(sessionId)) {
      const row = get(db, "SELECT model FROM sessions WHERE id = ?", sessionId);
      modelCache.set(sessionId, row?.model === null || row?.model === undefined ? null : String(row.model));
    }
    return modelCache.get(sessionId) ?? undefined;
  };

  const seqCache = new Map<string, number>();
  const nextSeq = (sessionId: string): number => {
    let value = seqCache.get(sessionId);
    if (value === undefined) {
      value = Number(get(db, "SELECT COALESCE(MAX(seq), 0) AS n FROM events WHERE session_id = ?", sessionId)?.n ?? 0);
    }
    value += 1;
    seqCache.set(sessionId, value);
    return value;
  };

  // One existence check per session per batch, not one per event.
  const knownSessions = new Set<string>();

  const ensureSession = (event: TraceEvent): void => {
    if (knownSessions.has(event.sessionId)) return;
    knownSessions.add(event.sessionId);
    const existing = get(db, "SELECT id FROM sessions WHERE id = ?", event.sessionId);
    if (existing) return;
    const start = event.type === "session.start" ? event.data : undefined;
    const title = start?.title ?? (start?.cwd ? basename(start.cwd) : "Untitled session");
    run(
      db,
      `INSERT INTO sessions (id, title, source, model, cwd, status, started_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
      event.sessionId,
      title,
      start?.source ?? "generic",
      start?.model ?? null,
      start?.cwd ?? null,
      event.ts,
      event.ts,
    );
    modelCache.set(event.sessionId, start?.model ?? null);
  };

  const updateSession = (event: TraceEvent, redactionCount: number): void => {
    const sessionId = event.sessionId;
    run(
      db,
      `UPDATE sessions
          SET event_count = event_count + 1,
              redaction_count = redaction_count + ?,
              started_at = MIN(started_at, ?),
              updated_at = MAX(updated_at, ?)
        WHERE id = ?`,
      redactionCount,
      event.ts,
      event.ts,
      sessionId,
    );

    switch (event.type) {
      case "session.start": {
        const data = event.data;
        if (data.model) modelCache.set(sessionId, data.model);
        run(
          db,
          `UPDATE sessions
              SET source = ?,
                  model = COALESCE(?, model),
                  cwd = COALESCE(?, cwd),
                  title = COALESCE(?, title),
                  status = 'active'
            WHERE id = ?`,
          data.source,
          data.model ?? null,
          data.cwd ?? null,
          data.title ?? null,
          sessionId,
        );
        break;
      }
      case "session.end": {
        const failed = /error|fail|abort|cancel/i.test(event.data.reason ?? "");
        run(
          db,
          `UPDATE sessions
              SET status = ?,
                  ended_at = CASE WHEN ended_at IS NULL OR ended_at < ? THEN ? ELSE ended_at END
            WHERE id = ?`,
          failed ? "error" : "completed",
          event.ts,
          event.ts,
          sessionId,
        );
        break;
      }
      case "prompt": {
        if (event.data.role !== "user") break;
        const title = truncate(event.data.text.replace(/\s+/g, " ").trim(), 80);
        if (title) {
          run(db, "UPDATE sessions SET title = ? WHERE id = ? AND title = 'Untitled session'", title, sessionId);
        }
        break;
      }
      case "token.usage": {
        const data = event.data;
        const cost =
          data.costUsd ??
          estimateCostUsd(
            {
              model: data.model ?? modelFor(sessionId),
              input: data.input,
              output: data.output,
              cacheRead: data.cacheRead,
              cacheWrite: data.cacheWrite,
            },
            options.pricing,
          );
        run(
          db,
          `UPDATE sessions
              SET input_tokens = input_tokens + ?,
                  output_tokens = output_tokens + ?,
                  cache_read_tokens = cache_read_tokens + ?,
                  cache_write_tokens = cache_write_tokens + ?,
                  reasoning_tokens = reasoning_tokens + ?,
                  cost_usd = cost_usd + ?
            WHERE id = ?`,
          data.input,
          data.output,
          data.cacheRead ?? 0,
          data.cacheWrite ?? 0,
          data.reasoning ?? 0,
          cost,
          sessionId,
        );
        break;
      }
      case "error": {
        run(
          db,
          "UPDATE sessions SET status = CASE WHEN status = 'active' THEN 'error' ELSE status END WHERE id = ?",
          sessionId,
        );
        break;
      }
      default:
        break;
    }
  };

  const projectSpan = (event: TraceEvent): void => {
    if (event.type === "tool.call") {
      const { toolCallId, name, input } = event.data;
      const existing = get(db, "SELECT id FROM spans WHERE session_id = ? AND tool_call_id = ?", event.sessionId, toolCallId);
      const inputJson = input === undefined ? null : JSON.stringify(input);
      if (existing) {
        run(
          db,
          "UPDATE spans SET name = ?, input_json = COALESCE(?, input_json) WHERE id = ?",
          name,
          inputJson,
          String(existing.id),
        );
        return;
      }
      run(
        db,
        `INSERT INTO spans (id, session_id, tool_call_id, name, status, started_at, input_json)
         VALUES (?, ?, ?, ?, 'running', ?, ?)`,
        newSpanId(),
        event.sessionId,
        toolCallId,
        name,
        event.ts,
        inputJson,
      );
      run(db, "UPDATE sessions SET tool_call_count = tool_call_count + 1 WHERE id = ?", event.sessionId);
      return;
    }

    if (event.type === "tool.result") {
      const { toolCallId, name, status, output, error, durationMs } = event.data;
      const span = get(
        db,
        "SELECT id, started_at FROM spans WHERE session_id = ? AND tool_call_id = ? ORDER BY started_at ASC LIMIT 1",
        event.sessionId,
        toolCallId,
      );
      const spanStatus = status === "error" ? "error" : "ok";
      if (span) {
        const computed = Date.parse(event.ts) - Date.parse(String(span.started_at));
        const duration = durationMs ?? (Number.isFinite(computed) ? Math.max(0, computed) : null);
        run(
          db,
          "UPDATE spans SET status = ?, ended_at = ?, duration_ms = ?, output = ?, error = ? WHERE id = ?",
          spanStatus,
          event.ts,
          duration,
          output ?? null,
          error ?? null,
          String(span.id),
        );
      } else {
        run(
          db,
          `INSERT INTO spans (id, session_id, tool_call_id, name, status, started_at, ended_at, duration_ms, output, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          newSpanId(),
          event.sessionId,
          toolCallId,
          name,
          spanStatus,
          event.ts,
          event.ts,
          durationMs ?? null,
          output ?? null,
          error ?? null,
        );
        run(db, "UPDATE sessions SET tool_call_count = tool_call_count + 1 WHERE id = ?", event.sessionId);
      }
    }
  };

  // Distinct file paths are counted once; load them per session on demand
  // instead of querying for every file edit.
  const filePaths = new Map<string, Set<string>>();
  const knownFilePaths = (sessionId: string): Set<string> => {
    let paths = filePaths.get(sessionId);
    if (!paths) {
      paths = new Set(all(db, "SELECT DISTINCT path FROM file_changes WHERE session_id = ?", sessionId).map((row) => String(row.path)));
      filePaths.set(sessionId, paths);
    }
    return paths;
  };

  const projectFileChange = (event: TraceEvent): void => {
    if (event.type !== "file.edit") return;
    const { path, change, additions, deletions, patch } = event.data;
    const paths = knownFilePaths(event.sessionId);
    const known = paths.has(path);
    run(
      db,
      `INSERT INTO file_changes (id, session_id, event_id, path, change, additions, deletions, patch, ts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newFileChangeId(),
      event.sessionId,
      event.id,
      path,
      change,
      additions,
      deletions,
      patch ?? null,
      event.ts,
    );
    if (!known) {
      paths.add(path);
      run(db, "UPDATE sessions SET file_count = file_count + 1 WHERE id = ?", event.sessionId);
    }
  };

  withTransaction(db, () => {
    inputs.forEach((raw, index) => {
      const validated = validateEvent(raw);
      if (!validated.ok) {
        skipped += 1;
        const details = validated.errors.map((issue) => `${issue.path} ${issue.message}`).join("; ");
        warn(`event ${index} rejected: ${details}`);
        return;
      }

      const event = validated.value;
      const redactedData = redactDeep(event.data);
      const redactedMeta = event.meta === undefined ? undefined : redactDeep(event.meta);
      const redactionHits = mergeRedactionHits(redactedData.hits, redactedMeta?.hits);
      const redactionCount = redactedData.count + (redactedMeta?.count ?? 0);

      const cleanResult = validateEvent({
        ...event,
        data: redactedData.value,
        ...(redactedMeta === undefined ? {} : { meta: redactedMeta.value }),
      });
      if (!cleanResult.ok) {
        skipped += 1;
        warn(`event ${index} rejected after redaction`);
        return;
      }
      const clean = cleanResult.value;

      ensureSession(clean);
      const seq = nextSeq(clean.sessionId);
      const inserted = run(
        db,
        `INSERT OR IGNORE INTO events (id, session_id, seq, ts, type, actor, data_json, meta_json, redaction_count, redaction_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        clean.id,
        clean.sessionId,
        seq,
        clean.ts,
        clean.type,
        clean.actor,
        JSON.stringify(clean.data),
        clean.meta === undefined ? null : JSON.stringify(clean.meta),
        redactionCount,
        redactionHits.length > 0 ? JSON.stringify(redactionHits) : null,
        new Date().toISOString(),
      );
      if (inserted.changes === 0) {
        skipped += 1;
        warn(`event ${index} skipped: duplicate id ${clean.id}`);
        return;
      }

      updateSession(clean, redactionCount);
      projectSpan(clean);
      projectFileChange(clean);
      for (const hit of redactionHits) {
        const existing = redactionRules.get(hit.rule);
        if (existing) existing.count += hit.count;
        else redactionRules.set(hit.rule, { ...hit });
      }
      redactions += redactionCount;
      ingested += 1;
      sessions.add(clean.sessionId);
    });
  });

  return {
    ingested,
    skipped,
    sessions: [...sessions],
    redactions,
    redactionRules: [...redactionRules.values()].sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule)),
    warnings,
  };
}
