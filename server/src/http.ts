import type { NextFunction, Request, Response } from "express";
import { isRecord } from "@agenttrace/shared";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function param(req: Request, name: string): string {
  const value = req.params[name];
  const first = Array.isArray(value) ? value[0] : value;
  if (!first) throw new ApiError(400, "invalid_request", `missing path parameter "${name}"`);
  return first;
}

export function queryString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function queryInt(
  value: unknown,
  options: { name: string; min: number; max: number; default: number },
): number {
  const raw = queryString(value);
  if (raw === undefined) return options.default;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < options.min || parsed > options.max) {
    throw new ApiError(
      400,
      "invalid_query",
      `${options.name} must be an integer between ${options.min} and ${options.max}`,
    );
  }
  return parsed;
}

export function queryEnum<T extends string>(value: unknown, allowed: readonly T[], name: string): T | undefined {
  const raw = queryString(value);
  if (raw === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new ApiError(400, "invalid_query", `${name} must be one of ${allowed.join(", ")}`);
  }
  return raw as T;
}

export function queryBool(value: unknown, name: string): boolean | undefined {
  const raw = queryString(value);
  if (raw === undefined) return undefined;
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  throw new ApiError(400, "invalid_query", `${name} must be true or false`);
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ApiError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  const status = isRecord(error) && typeof error.status === "number" ? error.status : undefined;
  if (status === 400) {
    res.status(400).json({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
    return;
  }
  if (status === 413) {
    res.status(413).json({ error: { code: "payload_too_large", message: "Request body is too large" } });
    return;
  }

  console.error("[agenttrace] unexpected error:", error);
  res.status(500).json({ error: { code: "internal_error", message: "Unexpected server error" } });
}
