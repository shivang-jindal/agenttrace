import { ValidationError } from "./schema.ts";
import type { ValidationIssue } from "./schema.ts";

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

/**
 * Resolve a model name against custom rules first, then the built-in table.
 * Custom rules let an operator correct a price without editing the source.
 */
export function priceForModel(model?: string | null, custom: readonly ModelPrice[] = []): ModelPrice {
  if (!model) return DEFAULT_MODEL_PRICE;
  return (
    custom.find((price) => price.pattern.test(model)) ??
    MODEL_PRICES.find((price) => price.pattern.test(model)) ??
    DEFAULT_MODEL_PRICE
  );
}

export interface UsageLike {
  model?: string | null;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export function estimateCostUsd(usage: UsageLike, custom: readonly ModelPrice[] = []): number {
  const price = priceForModel(usage.model, custom);
  const cost =
    ((usage.input ?? 0) * price.inputPerMTok +
      (usage.output ?? 0) * price.outputPerMTok +
      (usage.cacheRead ?? 0) * price.cacheReadPerMTok +
      (usage.cacheWrite ?? 0) * price.cacheWritePerMTok) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

const RULE_KEYS = new Set(["pattern", "label", "inputPerMTok", "outputPerMTok", "cacheReadPerMTok", "cacheWritePerMTok"]);

function priceNumber(value: unknown, path: string, issues: ValidationIssue[], fallback?: number): number | undefined {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    issues.push({ path, message: "must be a finite, non-negative number" });
    return undefined;
  }
  return value;
}

/**
 * Parse a pricing override file. Accepts a bare array of rules or
 * `{ "models": [...] }`; each rule needs a `pattern` and input/output prices
 * per million tokens. Unknown keys are rejected so a typo cannot silently
 * leave a rule at its default.
 */
export function parsePricingRules(input: unknown): ModelPrice[] {
  const issues: ValidationIssue[] = [];
  const list = Array.isArray(input)
    ? input
    : typeof input === "object" && input !== null && Array.isArray((input as { models?: unknown }).models)
      ? (input as { models: unknown[] }).models
      : undefined;
  if (!list) {
    throw new ValidationError("Pricing rules must be an array or { models: [...] }", [
      { path: "$", message: "expected an array of rules or an object with a models array" },
    ]);
  }

  const rules: ModelPrice[] = [];
  list.forEach((raw, index) => {
    const path = `$.models[${index}]`;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      issues.push({ path, message: "must be an object" });
      return;
    }
    const record = raw as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!RULE_KEYS.has(key)) issues.push({ path: `${path}.${key}`, message: "unknown key" });
    }
    const pattern = record.pattern;
    if (typeof pattern !== "string" || pattern.length === 0) {
      issues.push({ path: `${path}.pattern`, message: "must be a non-empty regular expression" });
      return;
    }
    let compiled: RegExp;
    try {
      compiled = new RegExp(pattern, "i");
    } catch (error) {
      issues.push({ path: `${path}.pattern`, message: `invalid regular expression: ${(error as Error).message}` });
      return;
    }
    const input = priceNumber(record.inputPerMTok, `${path}.inputPerMTok`, issues);
    const output = priceNumber(record.outputPerMTok, `${path}.outputPerMTok`, issues);
    const cacheRead = priceNumber(record.cacheReadPerMTok, `${path}.cacheReadPerMTok`, issues, 0);
    const cacheWrite = priceNumber(record.cacheWritePerMTok, `${path}.cacheWritePerMTok`, issues, 0);
    if (record.label !== undefined && typeof record.label !== "string") {
      issues.push({ path: `${path}.label`, message: "must be a string" });
    }
    if (input === undefined || output === undefined || cacheRead === undefined || cacheWrite === undefined) return;
    rules.push({
      pattern: compiled,
      label: typeof record.label === "string" && record.label.length > 0 ? record.label : pattern,
      inputPerMTok: input,
      outputPerMTok: output,
      cacheReadPerMTok: cacheRead,
      cacheWritePerMTok: cacheWrite,
    });
  });

  if (issues.length > 0) throw new ValidationError("Invalid pricing rules", issues);
  return rules;
}

/** Built-in and custom rules in the order they are matched, ending with the default. */
export function listModelPrices(custom: readonly ModelPrice[] = []): ModelPrice[] {
  return [...custom, ...MODEL_PRICES, DEFAULT_MODEL_PRICE];
}
