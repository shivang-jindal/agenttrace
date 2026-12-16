import { Router } from "express";
import type { Db } from "../db.ts";
import { ApiError, queryInt, queryString } from "../http.ts";
import { searchEvents } from "../storage/search.ts";

export function searchRouter(db: Db): Router {
  const router = Router();

  router.get("/", (req, res) => {
    const q = queryString(req.query.q);
    if (!q) throw new ApiError(400, "invalid_query", "q is required");
    const limit = queryInt(req.query.limit, { name: "limit", min: 1, max: 100, default: 25 });
    const offset = queryInt(req.query.offset, { name: "offset", min: 0, max: 100_000, default: 0 });
    res.json(searchEvents(db, q, limit, offset));
  });

  return router;
}
