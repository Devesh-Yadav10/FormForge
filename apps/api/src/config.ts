import { randomBytes } from "node:crypto";
const production = process.env.NODE_ENV === "production";
if (production && (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.trim().length ?? 0) < 32))
  throw new Error("Production requires DATABASE_URL and a random JWT_SECRET of at least 32 characters");

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET || randomBytes(32).toString("hex"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  corsOrigin: process.env.CORS_ORIGIN ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "http://localhost:5173"),
  seedDemo: !production && process.env.SEED_DEMO === "true",
};
