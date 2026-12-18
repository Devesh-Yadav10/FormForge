import "dotenv/config";
import { createStore } from "./index.js";

/** Apply schema.sql to the configured PostgreSQL database. */
const store = createStore();
await store.init();
console.log("Migration complete.");
process.exit(0);
