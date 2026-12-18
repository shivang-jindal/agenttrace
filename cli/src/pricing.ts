import { readFile } from "node:fs/promises";
import { parsePricingRules } from "@agenttrace/shared";
import type { ModelPrice } from "@agenttrace/shared";
import type { Flags } from "./args.ts";
import { CliError } from "./errors.ts";

/**
 * Load model price overrides from `--pricing <file>` or `$AGENTTRACE_PRICING`.
 * Returns an empty list when neither is set.
 */
export async function resolvePricing(flags: Flags, env: NodeJS.ProcessEnv = process.env): Promise<ModelPrice[]> {
  const path = typeof flags.pricing === "string" ? flags.pricing : env.AGENTTRACE_PRICING;
  if (!path) return [];

  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new CliError(`cannot read pricing file ${path}: ${(error as Error).message}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new CliError(`pricing file ${path} is not valid JSON: ${(error as Error).message}`);
  }

  try {
    return parsePricingRules(parsed);
  } catch (error) {
    const issues = (error as { issues?: Array<{ path: string; message: string }> }).issues ?? [];
    const detail = issues.length > 0 ? `: ${issues.map((issue) => `${issue.path} ${issue.message}`).join("; ")}` : "";
    throw new CliError(`invalid pricing file ${path}${detail}`);
  }
}
