import { MODEL_PRICES, listModelPrices, priceForModel } from "@agenttrace/shared";
import type { ModelPrice } from "@agenttrace/shared";
import type { Flags } from "../args.ts";
import { flagBool, flagString } from "../args.ts";
import type { CliIo } from "../io.ts";
import { resolvePricing } from "../pricing.ts";

export type PriceOrigin = "custom" | "builtin" | "default";

export interface PriceRow {
  pattern: string;
  label: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
  origin: PriceOrigin;
}

function originOf(index: number, customCount: number): PriceOrigin {
  if (index < customCount) return "custom";
  if (index < customCount + MODEL_PRICES.length) return "builtin";
  return "default";
}

export function priceRows(custom: readonly ModelPrice[]): PriceRow[] {
  return listModelPrices(custom).map((price, index) => ({
    pattern: price.pattern.source,
    label: price.label,
    inputPerMTok: price.inputPerMTok,
    outputPerMTok: price.outputPerMTok,
    cacheReadPerMTok: price.cacheReadPerMTok,
    cacheWritePerMTok: price.cacheWritePerMTok,
    origin: originOf(index, custom.length),
  }));
}

function usd(value: number): string {
  return `$${value.toFixed(2)}`;
}

function rowLine(row: PriceRow): string {
  const origin = row.origin.padEnd(7);
  const pattern = `/${row.pattern}/`.padEnd(28);
  const label = row.label.padEnd(24);
  return `  ${origin}${pattern}${label}in ${usd(row.inputPerMTok).padStart(8)}  out ${usd(row.outputPerMTok).padStart(8)}  cache r ${usd(row.cacheReadPerMTok).padStart(8)}  w ${usd(row.cacheWritePerMTok).padStart(8)}`;
}

/**
 * `agenttrace pricing` lists the price table in match order. With `--model`
 * it resolves one model exactly as ingest would, so an override can be
 * checked before importing a log.
 */
export async function runPricing(flags: Flags, io: CliIo): Promise<number> {
  const custom = await resolvePricing(flags);
  const model = flagString(flags, "model");
  const asJson = flagBool(flags, "json");

  if (model) {
    const price = priceForModel(model, custom);
    const row = priceRows(custom).find((candidate) => candidate.pattern === price.pattern.source);
    if (asJson) {
      io.stdout(JSON.stringify({ model, ...price, pattern: price.pattern.source, origin: row?.origin ?? "default" }, null, 2));
    } else {
      io.stdout(`${model} → ${price.label} (${row?.origin ?? "default"})`);
      io.stdout(`  input ${usd(price.inputPerMTok)}/M · output ${usd(price.outputPerMTok)}/M · cache read ${usd(price.cacheReadPerMTok)}/M · cache write ${usd(price.cacheWritePerMTok)}/M`);
    }
    return 0;
  }

  const rows = priceRows(custom);
  if (asJson) {
    io.stdout(JSON.stringify(rows, null, 2));
    return 0;
  }
  io.stdout(`agenttrace pricing · ${custom.length} custom rule(s), matched top to bottom`);
  for (const row of rows) io.stdout(rowLine(row));
  return 0;
}
