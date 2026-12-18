// Migrate once at build time, never during a cold start.
import { PgStore } from "../apps/api/dist/db/postgres.js";

if (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.trim().length ?? 0) < 32)
  throw new Error("Connect PostgreSQL and configure JWT_SECRET before deployment.");
const db = new PgStore(process.env.DATABASE_URL);
try {
  await db.init();
} finally {
  await db.close();
}
