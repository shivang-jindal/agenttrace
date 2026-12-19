import { Router } from "express";
import {
  ACTORS,
  EVENT_TYPES,
  SESSION_STATUSES,
  SOURCES,
  compareSessions,
  renderSessionHtml,
  renderSessionJson,
  renderSessionMarkdown,
} from "@agenttrace/shared";
import type { SessionDetail } from "@agenttrace/shared";
import type { Db } from "../db.ts";
import { ApiError, param, queryBool, queryEnum, queryInt, queryString } from "../http.ts";
import { getAggregates } from "../storage/aggregates.ts";
import { buildComparisonInput } from "../storage/comparison.ts";
import { buildExportBundle } from "../storage/export.ts";
import { listEvents } from "../storage/events.ts";
import { listFileChanges } from "../storage/files.ts";
import { deleteSession, getSession, listSessions } from "../storage/sessions.ts";
import type { SessionSort } from "../storage/sessions.ts";
import { listSpans } from "../storage/spans.ts";

const SORTS = ["recent", "oldest", "cost", "events"] as const;

function requireSession(db: Db, id: string) {
  const session = getSession(db, id);
  if (!session) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
  return session;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "session";
}

export function sessionsRouter(db: Db): Router {
  const router = Router();

  router.get("/", (req, res) => {
    res.json(
      listSessions(db, {
        q: queryString(req.query.q),
        source: queryEnum(req.query.source, SOURCES, "source"),
        status: queryEnum(req.query.status, SESSION_STATUSES, "status"),
        from: queryString(req.query.from),
        to: queryString(req.query.to),
        sort: (queryEnum(req.query.sort, SORTS, "sort") ?? "recent") as SessionSort,
        limit: queryInt(req.query.limit, { name: "limit", min: 1, max: 200, default: 50 }),
        offset: queryInt(req.query.offset, { name: "offset", min: 0, max: 1_000_000, default: 0 }),
      }),
    );
  });

  router.get("/:id", (req, res) => {
    const id = param(req, "id");
    const session = requireSession(db, id);
    const aggregates = getAggregates(db, id);
    if (!aggregates) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
    const detail: SessionDetail = { session, aggregates };
    res.json(detail);
  });

  router.delete("/:id", (req, res) => {
    const id = param(req, "id");
    if (!deleteSession(db, id)) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
    res.status(204).end();
  });

  router.get("/:id/events", (req, res) => {
    const id = param(req, "id");
    requireSession(db, id);
    const after = queryInt(req.query.after, { name: "after", min: 0, max: 1_000_000_000, default: 0 });
    res.json(
      listEvents(db, id, {
        type: queryEnum(req.query.type, EVENT_TYPES, "type"),
        actor: queryEnum(req.query.actor, ACTORS, "actor"),
        q: queryString(req.query.q),
        after: after > 0 ? after : undefined,
        limit: queryInt(req.query.limit, { name: "limit", min: 1, max: 500, default: 100 }),
        offset: queryInt(req.query.offset, { name: "offset", min: 0, max: 1_000_000, default: 0 }),
      }),
    );
  });

  router.get("/:id/spans", (req, res) => {
    const id = param(req, "id");
    requireSession(db, id);
    res.json({ items: listSpans(db, id) });
  });

  router.get("/:id/files", (req, res) => {
    const id = param(req, "id");
    requireSession(db, id);
    res.json({ items: listFileChanges(db, id) });
  });

  router.get("/:id/aggregates", (req, res) => {
    const id = param(req, "id");
    const aggregates = getAggregates(db, id);
    if (!aggregates) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
    res.json(aggregates);
  });

  router.get("/:id/export", (req, res) => {
    const id = param(req, "id");
    const format = queryEnum(req.query.format, ["json", "markdown", "html"] as const, "format") ?? "json";
    const bundle = buildExportBundle(db, id);
    if (!bundle) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
    const extension = format === "json" ? "json" : format === "markdown" ? "md" : "html";
    const contentType = format === "json" ? "application/json" : format === "markdown" ? "text/markdown" : "text/html";
    const body =
      format === "json"
        ? renderSessionJson(bundle)
        : format === "markdown"
          ? renderSessionMarkdown(bundle)
          : renderSessionHtml(bundle, {
              includePrompts: queryBool(req.query.prompts, "prompts"),
              includeToolDetails: queryBool(req.query.toolDetails, "toolDetails"),
              includePatches: queryBool(req.query.patches, "patches"),
            });
    res.setHeader("Content-Disposition", `attachment; filename="${slug(bundle.session.title)}-${id.slice(0, 8)}.${extension}"`);
    res.type(contentType).send(body);
  });

  router.get("/:id/compare/:otherId", (req, res) => {
    const id = param(req, "id");
    const otherId = param(req, "otherId");
    const left = buildComparisonInput(db, id);
    if (!left) throw new ApiError(404, "session_not_found", `Session ${id} was not found`);
    const right = buildComparisonInput(db, otherId);
    if (!right) throw new ApiError(404, "session_not_found", `Session ${otherId} was not found`);
    res.json(compareSessions(left, right));
  });

  return router;
}
