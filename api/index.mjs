import { createApp } from "../apps/api/dist/app.js";
import { PgStore } from "../apps/api/dist/db/postgres.js";

// Only use the hosted database. Share the connection pool across warm requests.
if (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.trim().length ?? 0) < 32)
  throw new Error("Missing production configuration.");
const app = createApp(new PgStore(process.env.DATABASE_URL));
app.set("trust proxy", 1);
export default app;
