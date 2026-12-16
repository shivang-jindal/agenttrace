import { Router } from "express";
import type { Db } from "../db.ts";
import { getStats } from "../storage/stats.ts";

export function statsRouter(db: Db): Router {
  const router = Router();
  router.get("/", (_req, res) => {
    res.json(getStats(db));
  });
  return router;
}
