export interface JsonlError {
  line: number;
  message: string;
}

export interface JsonlParseResult {
  records: unknown[];
  errors: JsonlError[];
}

/**
 * Accepts JSON Lines, or a single JSON array/object (pretty-printed exports).
 * Blank lines are ignored.
 */
export function parseJsonl(text: string): JsonlParseResult {
  const trimmed = text.trim();
  if (trimmed === "") return { records: [], errors: [] };

  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return { records: Array.isArray(parsed) ? parsed : [parsed], errors: [] };
    } catch (error) {
      return { records: [], errors: [{ line: 1, message: error instanceof Error ? error.message : String(error) }] };
    }
  }

  const records: unknown[] = [];
  const errors: JsonlError[] = [];
  text.split(/\r?\n/).forEach((line, index) => {
    const value = line.trim();
    if (!value) return;
    try {
      records.push(JSON.parse(value));
    } catch (error) {
      errors.push({ line: index + 1, message: error instanceof Error ? error.message : String(error) });
    }
  });
  return { records, errors };
}
