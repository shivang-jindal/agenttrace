import { describe, expect, it } from "vitest";
import { resolveDbPath } from "../src/config.ts";

describe("database path", () => {
  it("prefers the --db flag", () => {
    expect(resolveDbPath({ db: "flag.db" }, { AGENTTRACE_DB: "env.db" })).toBe("flag.db");
  });

  it("falls back to the environment", () => {
    expect(resolveDbPath({}, { AGENTTRACE_DB: "env.db" })).toBe("env.db");
  });

  it("uses the home directory by default", () => {
    const path = resolveDbPath({}, {});
    expect(path.replace(/\\/g, "/")).toMatch(/\.agenttrace\/agenttrace\.db$/);
  });
});
