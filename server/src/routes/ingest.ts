import { Router } from "express";
import { isRecord } from "@agenttrace/shared";
import type { ModelPrice } from "@agenttrace/shared";
import type { Db } from "../db.ts";
import { ApiError } from "../http.ts";
import { ingestEvents } from "../storage/ingest.ts";

export function ingestRouter(db: Db, pricing: ModelPrice[] = []): Router {
  const router = Router();

  router.post("/", (req, res) => {
    const body: unknown = req.body;
    const events = Array.isArray(body)
      ? body
      : isRecord(body) && Array.isArray(body.events)
        ? body.events
        : undefined;
    if (!events) {
      throw new ApiError(400, "invalid_body", "Expected an array of events or { events: [...] }");
    }
    res.json(ingestEvents(db, events, { pricing }));
  });

  return router;
}
