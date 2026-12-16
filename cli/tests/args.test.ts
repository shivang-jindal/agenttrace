import { describe, expect, it } from "vitest";
import { flagBool, flagNumber, flagString, parseArgs } from "../src/args.ts";

describe("argument parsing", () => {
  it("parses a command, positionals and value flags", () => {
    const parsed = parseArgs(["import", "log.jsonl", "--source", "claude-code", "--json"]);
    expect(parsed.command).toBe("import");
    expect(parsed.positionals).toEqual(["log.jsonl"]);
    expect(parsed.flags).toMatchObject({ source: "claude-code", json: true });
  });

  it("supports --key=value and flags before the command", () => {
    const parsed = parseArgs(["--db=C:\\data\\trace.db", "list", "--limit", "5"]);
    expect(parsed.command).toBe("list");
    expect(parsed.flags.db).toBe("C:\\data\\trace.db");
    expect(flagNumber(parsed.flags, "limit", 20)).toBe(5);
  });

  it("does not let boolean flags swallow the next argument", () => {
    const parsed = parseArgs(["import", "--json", "file.jsonl"]);
    expect(parsed.positionals).toEqual(["file.jsonl"]);
    expect(flagBool(parsed.flags, "json")).toBe(true);
  });

  it("stops flag parsing at --", () => {
    const parsed = parseArgs(["export", "--", "--not-a-flag"]);
    expect(parsed.command).toBe("export");
    expect(parsed.positionals).toEqual(["--not-a-flag"]);
  });

  it("maps -h and -v and rejects missing values", () => {
    expect(parseArgs(["-h"]).flags.help).toBe(true);
    expect(parseArgs(["-v"]).flags.version).toBe(true);
    const parsed = parseArgs(["list", "--db"]);
    expect(() => flagString(parsed.flags, "db")).toThrow("requires a value");
    expect(() => flagNumber({ limit: "nope" }, "limit", 1)).toThrow("must be a number");
    expect(flagNumber({}, "limit", 3)).toBe(3);
  });
});
