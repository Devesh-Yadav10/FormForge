import { createHash } from "node:crypto";
/**
 * Idempotent submission handling.
 *
 * The client sends an `Idempotency-Key` header. The first request executes
 * and its result is stored under the key; a retry with the same key returns
 * the stored result instead of creating a duplicate. Reusing a key with a
 * *different* payload is a conflict (HTTP 409), never a silent overwrite.
 *
 * This in-memory implementation shows the exact semantics; the API's
 * PostgreSQL store enforces the same contract with a UNIQUE constraint on
 * idempotency_keys.key inside the submission transaction, so it holds across
 * processes and restarts (see apps/api/src/db).
 */

export class IdempotencyConflictError extends Error {
  constructor(public key: string) {
    super(`Idempotency-Key "${key}" was already used with a different payload`);
    this.name = "IdempotencyConflictError";
  }
}

/** Stable stringify (sorted keys) so payload fingerprints are order-insensitive. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

export function fingerprint(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

interface StoredResult<T> { fingerprint: string; result: Promise<T>; createdAt: number }

export class IdempotencyStore<T> {
  private store = new Map<string, StoredResult<T>>();
  constructor(private ttlMs = 24 * 60 * 60 * 1000) {}

  /**
   * Run `execute` at most once per key. Concurrent calls with the same key
   * and payload all resolve to the first result.
   */
  async run(
    key: string, payload: unknown, execute: () => Promise<T> | T,
  ): Promise<{ result: T; replayed: boolean }> {
    this.evictExpired();
    const fp = fingerprint(payload);
    const existing = this.store.get(key);
    if (existing) {
      if (existing.fingerprint !== fp) throw new IdempotencyConflictError(key);
      return { result: await existing.result, replayed: true };
    }
    const entry = {fingerprint: fp, result: Promise.resolve().then(execute), createdAt: Infinity};
    this.store.set(key, entry);
    try {
      const result = await entry.result;
      entry.createdAt = Date.now();
      return { result, replayed: false };
    } catch (err) {
      this.store.delete(key);
      throw err;
    }
  }

  has(key: string): boolean { return this.store.has(key); }
  get size(): number { return this.store.size; }

  private evictExpired(): void {
    const cutoff = Date.now() - this.ttlMs;
    for (const [key, v] of this.store) if (v.createdAt < cutoff) this.store.delete(key);
  }
}
