import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getSession, openDatabase } from "@agenttrace/server";
import { importLogText } from "../src/commands/import.ts";
import { runPricing } from "../src/commands/pricing.ts";
import { resolvePricing } from "../src/pricing.ts";
import { claudeLog, fakeIo, tempDir } from "./helpers.ts";

describe("pricing overrides", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  afterEach(() => {
    temp?.cleanup();
    temp = undefined;
  });

  function writeRules(rules: unknown): { dir: string; dbPath: string; cleanup: () => void; file: string } {
    temp = tempDir();
    const file = join(temp.dir, "pricing.json");
    writeFileSync(file, JSON.stringify(rules));
    return { ...temp, file };
  }

  it("loads rules from --pricing and from the environment", async () => {
    const { file } = writeRules({ models: [{ pattern: "mine", inputPerMTok: 1, outputPerMTok: 2 }] });
    expect(await resolvePricing({ pricing: file }, {})).toHaveLength(1);
    expect(await resolvePricing({}, { AGENTTRACE_PRICING: file })).toHaveLength(1);
    expect(await resolvePricing({}, {})).toEqual([]);
  });

  it("reports unreadable, non-JSON and invalid pricing files", async () => {
    const { dir, file } = writeRules([]);
    await expect(resolvePricing({ pricing: join(dir, "missing.json") }, {})).rejects.toThrow("cannot read pricing file");

    const broken = join(dir, "broken.json");
    writeFileSync(broken, "{oops");
    await expect(resolvePricing({ pricing: broken }, {})).rejects.toThrow("not valid JSON");

    writeFileSync(file, JSON.stringify([{ pattern: "x" }]));
    await expect(resolvePricing({ pricing: file }, {})).rejects.toThrow("outputPerMTok");
  });

  it("applies the override when importing", async () => {
    const { dbPath, file } = writeRules([{ pattern: "claude-sonnet", inputPerMTok: 1, outputPerMTok: 2 }]);
    await importLogText(claudeLog, { dbPath, pricing: await resolvePricing({ pricing: file }, {}) });
    const db = openDatabase(dbPath);
    try {
      // 10 input tokens at $1/M + 5 output at $2/M
      expect(getSession(db, "ses_cli")?.costUsd).toBeCloseTo(0.00002, 8);
    } finally {
      db.close();
    }
  });

  it("lists the table and resolves one model", async () => {
    const { file } = writeRules([{ pattern: "claude-sonnet", label: "Contract", inputPerMTok: 1, outputPerMTok: 2 }]);
    const io = fakeIo();
    expect(await runPricing({ pricing: file }, io)).toBe(0);
    expect(io.stdoutLines[0]).toContain("1 custom rule");
    expect(io.stdoutLines.some((line) => line.includes("Contract"))).toBe(true);

    const resolved = fakeIo();
    expect(await runPricing({ pricing: file, model: "claude-sonnet-4-5" }, resolved)).toBe(0);
    expect(resolved.stdoutLines[0]).toContain("Contract");
    expect(resolved.stdoutLines[0]).toContain("custom");

    const json = fakeIo();
    expect(await runPricing({ pricing: file, model: "claude-sonnet-4-5", json: true }, json)).toBe(0);
    expect(JSON.parse(json.stdoutLines[0] ?? "{}")).toMatchObject({ model: "claude-sonnet-4-5", origin: "custom" });
  });
});
