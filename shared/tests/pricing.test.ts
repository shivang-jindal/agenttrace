import { describe, expect, it } from "vitest";
import {
  DEFAULT_MODEL_PRICE,
  estimateCostUsd,
  listModelPrices,
  parsePricingRules,
  priceForModel,
} from "../src/pricing.ts";
import { ValidationError } from "../src/schema.ts";

describe("cost estimates", () => {
  it("matches model families", () => {
    expect(priceForModel("claude-opus-4-5").label).toBe("Claude Opus-class");
    expect(priceForModel("claude-sonnet-4-5").label).toBe("Claude Sonnet-class");
    expect(priceForModel("claude-haiku-4").label).toBe("Claude Haiku-class");
    expect(priceForModel("gpt-5.1").label).toBe("OpenAI frontier-class");
    expect(priceForModel("unknown-model")).toBe(DEFAULT_MODEL_PRICE);
    expect(priceForModel(null)).toBe(DEFAULT_MODEL_PRICE);
  });

  it("estimates input and output cost per million tokens", () => {
    expect(estimateCostUsd({ model: "claude-sonnet-4-5", input: 1_000_000, output: 1_000_000 })).toBe(18);
    expect(estimateCostUsd({ model: "claude-sonnet-4-5", cacheRead: 1_000_000 })).toBe(0.3);
  });

  it("rounds to six decimals", () => {
    expect(estimateCostUsd({ model: "claude-sonnet-4-5", input: 1234 })).toBe(0.003702);
    expect(estimateCostUsd({})).toBe(0);
  });
});

describe("pricing overrides", () => {
  it("parses a bare array and an object with models", () => {
    const rule = { pattern: "my-model", inputPerMTok: 2, outputPerMTok: 8 };
    const bare = parsePricingRules([rule]);
    expect(bare).toHaveLength(1);
    expect(bare[0]?.label).toBe("my-model");
    expect(bare[0]?.cacheReadPerMTok).toBe(0);
    expect(parsePricingRules({ models: [rule] })).toHaveLength(1);
  });

  it("matches custom rules before built-ins, case-insensitively", () => {
    const rules = parsePricingRules([{ pattern: "claude-sonnet", label: "My contract", inputPerMTok: 1, outputPerMTok: 2 }]);
    expect(priceForModel("Claude-Sonnet-4-5", rules).label).toBe("My contract");
    expect(priceForModel("claude-opus-4-5", rules).label).toBe("Claude Opus-class");
    expect(estimateCostUsd({ model: "claude-sonnet-4-5", input: 1_000_000, output: 1_000_000 }, rules)).toBe(3);
  });

  it("lists custom rules first and the default last", () => {
    const rules = parsePricingRules([{ pattern: "x", inputPerMTok: 1, outputPerMTok: 1 }]);
    const all = listModelPrices(rules);
    expect(all[0]?.pattern.source).toBe("x");
    expect(all[all.length - 1]).toBe(DEFAULT_MODEL_PRICE);
  });

  it("rejects malformed rules with paths", () => {
    const expectIssues = (input: unknown, path: string) => {
      try {
        parsePricingRules(input);
        expect.unreachable("should have thrown");
      } catch (error) {
        expect(error).toBeInstanceOf(ValidationError);
        const issues = (error as ValidationError).issues;
        expect(issues.some((issue) => issue.path === path)).toBe(true);
      }
    };

    expectIssues({ nope: true }, "$");
    expectIssues([null], "$.models[0]");
    expectIssues([{ pattern: "(", inputPerMTok: 1, outputPerMTok: 1 }], "$.models[0].pattern");
    expectIssues([{ pattern: "x", inputPerMTok: -1, outputPerMTok: 1 }], "$.models[0].inputPerMTok");
    expectIssues([{ pattern: "x", inputPerMTok: 1 }], "$.models[0].outputPerMTok");
    expectIssues([{ pattern: "x", inputPerMTok: 1, outputPerMTok: 1, extra: 1 }], "$.models[0].extra");
  });
});
