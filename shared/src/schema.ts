import { isJsonValue, isRecord } from "./json.ts";
import type { JsonValue } from "./json.ts";

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: ValidationIssue[] };

export interface Schema<T> {
  /** Type marker only. Never present at runtime. */
  readonly _output?: T;
  validate(input: unknown, path?: string): ValidationResult<T>;
  optional(): Schema<T | undefined>;
  nullable(): Schema<T | null>;
  default(value: T): Schema<T>;
  refine(check: (value: T) => boolean, message: string): Schema<T>;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

export function success<T>(value: T): ValidationResult<T> {
  return { ok: true, value };
}

export function failure<T>(path: string, message: string): ValidationResult<T> {
  return { ok: false, errors: [{ path, message }] };
}

export function describeType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function joinPath(base: string, key: string | number): string {
  if (typeof key === "number") return `${base}[${key}]`;
  return base === "$" ? `$.${key}` : `${base}.${key}`;
}

class SchemaImpl<T> implements Schema<T> {
  declare readonly _output?: T;
  private readonly check: (input: unknown, path: string) => ValidationResult<T>;

  constructor(check: (input: unknown, path: string) => ValidationResult<T>) {
    this.check = check;
  }

  validate(input: unknown, path = "$"): ValidationResult<T> {
    return this.check(input, path);
  }

  optional(): Schema<T | undefined> {
    return new SchemaImpl<T | undefined>((input, path) =>
      input === undefined ? success(undefined) : this.check(input, path),
    );
  }

  nullable(): Schema<T | null> {
    return new SchemaImpl<T | null>((input, path) =>
      input === null ? success(null) : this.check(input, path),
    );
  }

  default(value: T): Schema<T> {
    return new SchemaImpl<T>((input, path) =>
      input === undefined ? success(value) : this.check(input, path),
    );
  }

  refine(check: (value: T) => boolean, message: string): Schema<T> {
    return new SchemaImpl<T>((input, path) => {
      const result = this.check(input, path);
      if (!result.ok) return result;
      if (!check(result.value)) return failure(path, message);
      return result;
    });
  }
}

export function fromCheck<T>(check: (input: unknown, path: string) => ValidationResult<T>): Schema<T> {
  return new SchemaImpl(check);
}

export interface StringOptions {
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  trim?: boolean;
}

export interface NumberOptions {
  min?: number;
  max?: number;
  integer?: boolean;
}

export interface ArrayOptions {
  min?: number;
  max?: number;
}

export interface ObjectOptions {
  /** Keep keys that are not part of the shape. Defaults to false (strip). */
  passthrough?: boolean;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export const s = {
  unknown(): Schema<unknown> {
    return fromCheck((input) => success(input));
  },

  json(): Schema<JsonValue> {
    return fromCheck((input, path) =>
      isJsonValue(input) ? success(input) : failure(path, `expected JSON value, received ${describeType(input)}`),
    );
  },

  string(options: StringOptions = {}): Schema<string> {
    return fromCheck((input, path) => {
      if (typeof input !== "string") return failure(path, `expected string, received ${describeType(input)}`);
      const value = options.trim ? input.trim() : input;
      if (options.minLength !== undefined && value.length < options.minLength) {
        return failure(path, `expected at least ${options.minLength} characters`);
      }
      if (options.maxLength !== undefined && value.length > options.maxLength) {
        return failure(path, `expected at most ${options.maxLength} characters`);
      }
      if (options.pattern) {
        const pattern = new RegExp(options.pattern.source, options.pattern.flags.replace("g", ""));
        if (!pattern.test(value)) return failure(path, `does not match ${options.pattern}`);
      }
      return success(value);
    });
  },

  number(options: NumberOptions = {}): Schema<number> {
    return fromCheck((input, path) => {
      if (typeof input !== "number" || !Number.isFinite(input)) {
        return failure(path, `expected number, received ${describeType(input)}`);
      }
      if (options.integer && !Number.isInteger(input)) return failure(path, "expected an integer");
      if (options.min !== undefined && input < options.min) return failure(path, `expected >= ${options.min}`);
      if (options.max !== undefined && input > options.max) return failure(path, `expected <= ${options.max}`);
      return success(input);
    });
  },

  boolean(): Schema<boolean> {
    return fromCheck((input, path) =>
      typeof input === "boolean" ? success(input) : failure(path, `expected boolean, received ${describeType(input)}`),
    );
  },

  literal<T extends string | number | boolean | null>(value: T): Schema<T> {
    return fromCheck((input, path) =>
      input === value ? success(value) : failure(path, `expected ${JSON.stringify(value)}`),
    );
  },

  enum<const T extends readonly string[]>(values: T): Schema<T[number]> {
    return fromCheck<T[number]>((input, path) => {
      if (typeof input === "string" && (values as readonly string[]).includes(input)) {
        return success(input as T[number]);
      }
      return failure(path, `expected one of ${values.join(", ")}, received ${JSON.stringify(input)}`);
    });
  },

  array<T>(item: Schema<T>, options: ArrayOptions = {}): Schema<T[]> {
    return fromCheck((input, path) => {
      if (!Array.isArray(input)) return failure(path, `expected array, received ${describeType(input)}`);
      if (options.min !== undefined && input.length < options.min) {
        return failure(path, `expected at least ${options.min} items`);
      }
      if (options.max !== undefined && input.length > options.max) {
        return failure(path, `expected at most ${options.max} items`);
      }
      const value: T[] = [];
      const errors: ValidationIssue[] = [];
      input.forEach((entry, index) => {
        const result = item.validate(entry, joinPath(path, index));
        if (result.ok) value.push(result.value);
        else errors.push(...result.errors);
      });
      return errors.length > 0 ? { ok: false, errors } : success(value);
    });
  },

  record<T>(value: Schema<T>): Schema<Record<string, T>> {
    return fromCheck((input, path) => {
      if (!isRecord(input)) return failure(path, `expected object, received ${describeType(input)}`);
      const out: Record<string, T> = {};
      const errors: ValidationIssue[] = [];
      for (const [key, entry] of Object.entries(input)) {
        const result = value.validate(entry, joinPath(path, key));
        if (result.ok) out[key] = result.value;
        else errors.push(...result.errors);
      }
      return errors.length > 0 ? { ok: false, errors } : success(out);
    });
  },

  object<const T extends Record<string, Schema<unknown>>>(
    shape: T,
    options: ObjectOptions = {},
  ): Schema<{ [K in keyof T]: Infer<T[K]> }> {
    type Output = { [K in keyof T]: Infer<T[K]> };
    return fromCheck<Output>((input, path) => {
      if (!isRecord(input)) return failure(path, `expected object, received ${describeType(input)}`);
      const value: Record<string, unknown> = {};
      const errors: ValidationIssue[] = [];
      for (const [key, schema] of Object.entries(shape)) {
        const result = schema.validate(input[key], joinPath(path, key));
        if (result.ok) value[key] = result.value;
        else errors.push(...result.errors);
      }
      if (options.passthrough) {
        for (const [key, entry] of Object.entries(input)) {
          if (!(key in shape)) value[key] = entry;
        }
      }
      return errors.length > 0 ? { ok: false, errors } : success(value as Output);
    });
  },

  union<const T extends readonly Schema<unknown>[]>(options: T): Schema<Infer<T[number]>> {
    return fromCheck<Infer<T[number]>>((input, path) => {
      const errors: ValidationIssue[] = [];
      for (const option of options) {
        const result = option.validate(input, path);
        if (result.ok) return result as ValidationResult<Infer<T[number]>>;
        errors.push(...result.errors);
      }
      return {
        ok: false,
        errors: [{ path, message: `expected one of ${options.length} variants` }, ...errors.slice(0, 4)],
      };
    });
  },

  isoDate(): Schema<string> {
    return fromCheck((input, path) => {
      if (typeof input !== "string") return failure(path, `expected ISO date string, received ${describeType(input)}`);
      if (!ISO_DATE.test(input) || Number.isNaN(Date.parse(input))) {
        return failure(path, "expected an ISO-8601 timestamp");
      }
      return success(input);
    });
  },
};

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(message: string, issues: ValidationIssue[]) {
    super(message);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

export function parse<T>(schema: Schema<T>, input: unknown): T {
  const result = schema.validate(input);
  if (!result.ok) throw new ValidationError("Validation failed", result.errors);
  return result.value;
}
