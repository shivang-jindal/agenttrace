import { describe, expect, it } from "vitest";
import { DEFAULT_MODEL_PRICE, estimateCostUsd, priceForModel } from "../src/pricing.ts";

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
