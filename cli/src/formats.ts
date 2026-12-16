import type { SourceFormat } from "@agenttrace/shared";
import { CliError } from "./errors.ts";

const FORMATS: readonly SourceFormat[] = ["canonical", "claude-code", "opencode", "hook", "generic"];

export function formatFromFlag(value: string | undefined): SourceFormat | undefined {
  if (!value || value === "auto") return undefined;
  if (!(FORMATS as readonly string[]).includes(value)) {
    throw new CliError(`--source must be one of auto, ${FORMATS.join(", ")}`);
  }
  return value as SourceFormat;
}
