export interface ModelPrice {
  pattern: RegExp;
  label: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
}

/**
 * Deliberately coarse, public list-price estimates by model family. Prices
 * change often; treat the result as a relative estimate, not an invoice.
 */
export const MODEL_PRICES: readonly ModelPrice[] = [
  {
    pattern: /claude.*opus/i,
    label: "Claude Opus-class",
    inputPerMTok: 15,
    outputPerMTok: 75,
    cacheReadPerMTok: 1.5,
    cacheWritePerMTok: 18.75,
  },
  {
    pattern: /claude.*haiku/i,
    label: "Claude Haiku-class",
    inputPerMTok: 0.8,
    outputPerMTok: 4,
    cacheReadPerMTok: 0.08,
    cacheWritePerMTok: 1,
  },
  {
    pattern: /claude.*(sonnet|4[-.]?5)/i,
    label: "Claude Sonnet-class",
    inputPerMTok: 3,
    outputPerMTok: 15,
    cacheReadPerMTok: 0.3,
    cacheWritePerMTok: 3.75,
  },
  {
    pattern: /gpt-5|o3|o4/i,
    label: "OpenAI frontier-class",
    inputPerMTok: 1.25,
    outputPerMTok: 10,
    cacheReadPerMTok: 0.125,
    cacheWritePerMTok: 1.25,
  },
  {
    pattern: /gpt-4o/i,
    label: "GPT-4o-class",
    inputPerMTok: 2.5,
    outputPerMTok: 10,
    cacheReadPerMTok: 1.25,
    cacheWritePerMTok: 2.5,
  },
  {
    pattern: /gemini.*(pro|2\.5)/i,
    label: "Gemini Pro-class",
    inputPerMTok: 1.25,
    outputPerMTok: 10,
    cacheReadPerMTok: 0.31,
    cacheWritePerMTok: 1.25,
  },
] as const;

export const DEFAULT_MODEL_PRICE: ModelPrice = {
  pattern: /.*/,
  label: "Default estimate",
  inputPerMTok: 3,
  outputPerMTok: 15,
  cacheReadPerMTok: 0.3,
  cacheWritePerMTok: 3.75,
};

export function priceForModel(model?: string | null): ModelPrice {
  if (!model) return DEFAULT_MODEL_PRICE;
  return MODEL_PRICES.find((price) => price.pattern.test(model)) ?? DEFAULT_MODEL_PRICE;
}

export interface UsageLike {
  model?: string | null;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export function estimateCostUsd(usage: UsageLike): number {
  const price = priceForModel(usage.model);
  const cost =
    ((usage.input ?? 0) * price.inputPerMTok +
      (usage.output ?? 0) * price.outputPerMTok +
      (usage.cacheRead ?? 0) * price.cacheReadPerMTok +
      (usage.cacheWrite ?? 0) * price.cacheWritePerMTok) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
