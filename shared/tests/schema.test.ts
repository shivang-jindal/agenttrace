import { describe, expect, it } from "vitest";
import { ValidationError, parse, s } from "../src/schema.ts";

describe("plain validator", () => {
  it("validates nested objects and strips unknown keys", () => {
    const schema = s.object({
      name: s.string({ minLength: 2 }),
      tags: s.array(s.string()),
      nested: s.object({ count: s.number({ integer: true, min: 0 }) }),
    });
    const result = schema.validate({ name: "ok", tags: ["a"], nested: { count: 2 }, extra: true });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ name: "ok", tags: ["a"], nested: { count: 2 } });
      expect("extra" in result.value).toBe(false);
    }
  });

  it("collects every error instead of stopping at the first", () => {
    const schema = s.object({ a: s.string(), b: s.number(), c: s.boolean() });
    const result = schema.validate({ a: 1, b: "x", c: null });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.path)).toEqual(["$.a", "$.b", "$.c"]);
    }
  });

  it("supports optional, nullable and default", () => {
    const schema = s.object({
      a: s.string().optional(),
      b: s.string().nullable(),
      c: s.number().default(7),
    });
    expect(schema.validate({ b: null })).toEqual({ ok: true, value: { a: undefined, b: null, c: 7 } });
    expect(schema.validate({ a: "x", b: "y", c: 1 }).ok).toBe(true);
  });

  it("supports enums, literals and unions", () => {
    const schema = s.union([s.literal("on"), s.literal("off"), s.enum(["auto"] as const)]);
    expect(schema.validate("on").ok).toBe(true);
    expect(schema.validate("auto").ok).toBe(true);
    expect(schema.validate("maybe").ok).toBe(false);
  });

  it("rejects non-ISO dates", () => {
    const schema = s.isoDate();
    expect(schema.validate("2026-01-02T03:04:05.000Z").ok).toBe(true);
    expect(schema.validate("January 2, 2026").ok).toBe(false);
    expect(schema.validate("2026-13-40T99:99:99Z").ok).toBe(false);
  });

  it("rejects arrays where an object is expected", () => {
    const result = s.record(s.string()).validate(["not", "a", "record"]);
    expect(result.ok).toBe(false);
  });

  it("trims strings when asked", () => {
    const result = s.string({ trim: true }).validate("  padded  ");
    expect(result).toEqual({ ok: true, value: "padded" });
  });

  it("throws ValidationError from parse", () => {
    expect(() => parse(s.number(), "nope")).toThrowError(ValidationError);
    try {
      parse(s.number(), "nope");
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).issues[0]?.path).toBe("$");
    }
  });

  it("applies refine after base validation", () => {
    const even = s.number().refine((value) => value % 2 === 0, "expected an even number");
    expect(even.validate(4).ok).toBe(true);
    expect(even.validate(5).ok).toBe(false);
  });
});
