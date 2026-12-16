import { homedir } from "node:os";
import { join } from "node:path";
import type { Flags } from "./args.ts";

export function resolveDbPath(flags: Flags = {}, env: NodeJS.ProcessEnv = process.env): string {
  const fromFlag = typeof flags.db === "string" ? flags.db : undefined;
  return fromFlag ?? env.AGENTTRACE_DB ?? join(homedir(), ".agenttrace", "agenttrace.db");
}
