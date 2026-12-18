import type { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import { ZodError, type ZodSchema } from "zod";
import { IdempotencyConflictError } from "@dfb/engine";
import { RevisionConflictError } from "../db/store.js";

/** General API rate limit. */
export const apiLimiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.API_REQUESTS_PER_MINUTE ?? 300), standardHeaders: true, legacyHeaders: false });
/** Stricter limit for auth + public submission endpoints. */
export const strictLimiter = rateLimit({ windowMs: 60_000, limit: Number(process.env.STRICT_REQUESTS_PER_MINUTE ?? 60), standardHeaders: true, legacyHeaders: false });

/** Validate req.body against a zod schema; 400 with field errors on failure. */
export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({ error: "Validation failed", details: result.error.flatten() });
      return;
    }
    req.body = result.data;
    next();
  };
}

/**
 * Read and sanity-check the Idempotency-Key header. The actual duplicate
 * prevention happens transactionally in the store (unique constraint);
 * this middleware only normalises the key onto the request.
 */
export function idempotencyKey(req: Request, res: Response, next: NextFunction): void {
  const key = req.header("idempotency-key")?.trim() || null;
  if (!key || key.length < 8 || key.length > 200) {
    res.status(400).json({ error: "Idempotency-Key must be 8-200 characters" });
    return;
  }
  req.idempotencyKey = key;
  next();
}

/** Wrap async route handlers so rejections reach the error handler. */
export function asyncHandler(
  fn: (req: Request, res: Response) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };
}

/** Central error handler: maps domain errors to HTTP status codes. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof RevisionConflictError) {
    res.status(409).json({ error: err.message, code: "REVISION_CONFLICT", currentRevision: err.currentRevision });
    return;
  }
  if (err instanceof IdempotencyConflictError) {
    res.status(409).json({ error: err.message, code: "IDEMPOTENCY_CONFLICT" });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: "Validation failed", details: err.flatten() });
    return;
  }
  const failure = err as { type?: string; status: number; name?: string; code?: string };
  if (failure?.type === "entity.parse.failed" || failure?.type === "entity.too.large") {
    res.status(failure.status).json({ error: "Invalid or oversized request body" }); return;
  }
  console.error("Request failed", failure?.code ?? failure?.name);
  res.status(500).json({ error: "Internal server error" });
}
