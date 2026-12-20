import { CliError } from "./errors.ts";

export type FlagValue = string | boolean;
export type Flags = Record<string, FlagValue>;

export interface ParsedArgs {
  command?: string;
  positionals: string[];
  flags: Flags;
}

/** Flags that never consume the next argument. */
const BOOLEAN_FLAGS = new Set([
  "json",
  "quiet",
  "strict",
  "help",
  "version",
  "dry-run",
  "force",
  "no-color",
  "no-prompts",
  "no-tool-details",
  "no-patches",
  "once",
  "open",
  "encrypt",
  "yes",
]);

export function parseArgs(argv: string[]): ParsedArgs {
  const flags: Flags = {};
  const positionals: string[] = [];
  let stopFlags = false;
  let index = 0;

  while (index < argv.length) {
    const token = argv[index]!;
    if (stopFlags) {
      positionals.push(token);
      index += 1;
      continue;
    }
    if (token === "--") {
      stopFlags = true;
      index += 1;
      continue;
    }
    if (token === "-h") {
      flags.help = true;
      index += 1;
      continue;
    }
    if (token === "-v") {
      flags.version = true;
      index += 1;
      continue;
    }
    if (token.startsWith("--")) {
      const body = token.slice(2);
      const equals = body.indexOf("=");
      if (equals >= 0) {
        flags[body.slice(0, equals)] = body.slice(equals + 1);
        index += 1;
        continue;
      }
      if (BOOLEAN_FLAGS.has(body)) {
        flags[body] = true;
        index += 1;
        continue;
      }
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[body] = next;
        index += 2;
      } else {
        flags[body] = true;
        index += 1;
      }
      continue;
    }
    positionals.push(token);
    index += 1;
  }

  const command = positionals.shift();
  return { command, positionals, flags };
}

export function flagString(flags: Flags, name: string): string | undefined {
  const value = flags[name];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new CliError(`--${name} requires a value`);
  return value;
}

export function flagBool(flags: Flags, name: string): boolean {
  return flags[name] === true;
}

export function flagNumber(flags: Flags, name: string, fallback: number): number {
  const raw = flagString(flags, name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new CliError(`--${name} must be a number`);
  return value;
}
