import { MemoryStore } from "./memory.js";
import { PgStore } from "./postgres.js";
import type { Store } from "./store.js";

export * from "./store.js";

/** PostgreSQL when DATABASE_URL is set, in-memory store otherwise. */
export function createStore(): Store {
  const url = process.env.DATABASE_URL;
  if (url) {
    console.log("[db] using PostgreSQL store");
    return new PgStore(url);
  }
  console.log("[db] DATABASE_URL not set — using in-memory store (data resets on restart)");
  return new MemoryStore();
}
