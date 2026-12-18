import { isRecord } from "./json.ts";

export interface RedactionRule {
  id: string;
  label: string;
  pattern: RegExp;
  replacement: string;
}

/**
 * Applied in order. More specific token patterns run before generic
 * assignments and before email, so a key is labelled as a key rather than
 * being swallowed by a broader rule.
 */
export const REDACTION_RULES: readonly RedactionRule[] = [
  {
    id: "private-key",
    label: "Private key block",
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: "[REDACTED:private-key]",
  },
  {
    id: "anthropic-key",
    label: "Anthropic API key",
    pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g,
    replacement: "[REDACTED:anthropic-key]",
  },
  {
    id: "openai-key",
    label: "OpenAI API key",
    pattern: /\bsk-(?!ant-)[A-Za-z0-9_-]{20,}\b/g,
    replacement: "[REDACTED:openai-key]",
  },
  {
    id: "github-token",
    label: "GitHub token",
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    replacement: "[REDACTED:github-token]",
  },
  {
    id: "aws-access-key",
    label: "AWS access key",
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: "[REDACTED:aws-access-key]",
  },
  {
    id: "google-api-key",
    label: "Google API key",
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    replacement: "[REDACTED:google-api-key]",
  },
  {
    id: "slack-token",
    label: "Slack token",
    pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    replacement: "[REDACTED:slack-token]",
  },
  {
    id: "jwt",
    label: "JSON Web Token",
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replacement: "[REDACTED:jwt]",
  },
  {
    id: "bearer",
    label: "Bearer token",
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
    replacement: "Bearer [REDACTED:bearer]",
  },
  {
    id: "url-credentials",
    label: "Credentials in URL",
    pattern: /(\/\/)[^/\s:@]+:[^/\s@]+@/g,
    replacement: "$1[REDACTED:credentials]@",
  },
  {
    id: "secret-assignment",
    label: "Secret assignment",
    pattern:
      /\b([A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*)\s*[:=]\s*["']?(?!\[REDACTED:)([^\s"',;]{8,})/g,
    replacement: "$1=[REDACTED:secret]",
  },
  {
    id: "email",
    label: "Email address",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    replacement: "[REDACTED:email]",
  },
] as const;

export interface RedactionHit {
  rule: string;
  label: string;
  count: number;
}

export interface RedactionResult {
  value: string;
  hits: RedactionHit[];
}

function cloneGlobal(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

export function redactString(input: string): RedactionResult {
  let value = input;
  const hits = new Map<string, RedactionHit>();

  for (const rule of REDACTION_RULES) {
    let count = 0;
    value = value.replace(cloneGlobal(rule.pattern), (...args: unknown[]) => {
      count += 1;
      // Function replacements are literal, so expand $1/$2 ourselves from the
      // capture groups. (String replacements would expand them automatically.)
      return rule.replacement.replace(/\$(\d+)/g, (_token, index: string) => {
        return String(args[Number(index)] ?? "");
      });
    });
    if (count > 0) {
      const existing = hits.get(rule.id);
      if (existing) existing.count += count;
      else hits.set(rule.id, { rule: rule.id, label: rule.label, count });
    }
  }

  return { value, hits: [...hits.values()] };
}

export interface DeepRedactionResult<T> {
  value: T;
  hits: RedactionHit[];
  count: number;
}

/**
 * Merge rule hit lists from several sources (data and meta of one event, or
 * every event of a session). Counts are summed per rule and sorted by count.
 */
export function mergeRedactionHits(...lists: Array<readonly RedactionHit[] | undefined>): RedactionHit[] {
  const totals = new Map<string, RedactionHit>();
  for (const list of lists) {
    if (!list) continue;
    for (const hit of list) {
      const existing = totals.get(hit.rule);
      if (existing) existing.count += hit.count;
      else totals.set(hit.rule, { ...hit });
    }
  }
  return [...totals.values()].sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule));
}

/**
 * Coerce stored or untrusted hit data into a clean list. Accepts the JSON
 * string form used in SQLite columns as well as already-parsed arrays.
 */
export function parseRedactionHits(value: unknown): RedactionHit[] {
  let input = value;
  if (typeof input === "string") {
    if (input.length === 0) return [];
    try {
      input = JSON.parse(input) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(input)) return [];
  const hits: RedactionHit[] = [];
  for (const item of input) {
    if (!isRecord(item)) continue;
    const rule = typeof item.rule === "string" && item.rule.length > 0 ? item.rule : undefined;
    if (!rule) continue;
    const rawCount = typeof item.count === "number" ? item.count : Number(item.count);
    const count = Number.isFinite(rawCount) ? Math.max(0, Math.trunc(rawCount)) : 0;
    if (count === 0) continue;
    hits.push({ rule, label: typeof item.label === "string" && item.label ? item.label : rule, count });
  }
  return mergeRedactionHits(hits);
}

/**
 * Walk a JSON-ish value and redact every string. Object keys are preserved;
 * only values are rewritten.
 */
export function redactDeep<T>(input: T): DeepRedactionResult<T> {
  const totals = new Map<string, RedactionHit>();

  const walk = (value: unknown): unknown => {
    if (typeof value === "string") {
      const result = redactString(value);
      for (const hit of result.hits) {
        const existing = totals.get(hit.rule);
        if (existing) existing.count += hit.count;
        else totals.set(hit.rule, { ...hit });
      }
      return result.value;
    }
    if (Array.isArray(value)) return value.map(walk);
    if (isRecord(value)) {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value)) out[key] = walk(entry);
      return out;
    }
    return value;
  };

  const value = walk(input) as T;
  const hits = [...totals.values()];
  return { value, hits, count: hits.reduce((sum, hit) => sum + hit.count, 0) };
}
