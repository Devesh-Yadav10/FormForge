import "dotenv/config";
import bcrypt from "bcryptjs";
import { createStore, type Store } from "../db/index.js";
import { DEMO_EMAIL, DEMO_PASSWORD, sampleJobApplication } from "./sample.js";

/**
 * Seed a demo account + the sample job-application form (published as v1).
 * Idempotent: safe to run repeatedly. With the in-memory store the API also
 * runs this automatically on boot (SEED_DEMO=true), because memory does not
 * survive between processes; with PostgreSQL, `npm run seed` persists it.
 */
export async function seedDemo(store: Store): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("Demo seed disabled in production");
  let user = await store.getUserByEmail(DEMO_EMAIL);
  if (!user) {
    user = await store.createUser(DEMO_EMAIL, "Demo User", await bcrypt.hash(DEMO_PASSWORD, 10));
    console.log(`[seed] created demo user ${DEMO_EMAIL}`);
  }
  const existing = await store.listFormsForUser(user.id);
  if (existing.some((f) => f.title === sampleJobApplication.title)) return;
  const form = await store.createForm(user.id, sampleJobApplication);
  await store.publishForm(form, user.id, "Initial published version");
  console.log(`[seed] created + published sample form "${sampleJobApplication.title}" (${form.id})`);
}

if (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js")) {
  const store = createStore();
  await store.init();
  await seedDemo(store);
  process.exit(0);
}
