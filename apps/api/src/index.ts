import "dotenv/config";
import {fileURLToPath} from "node:url";
import {existsSync} from "node:fs";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { createStore } from "./db/index.js";
import { seedDemo } from "./seed/seed.js";

const store = createStore();
await store.init();
if (config.seedDemo) await seedDemo(store);

const webRoot = fileURLToPath(new URL("../../web/dist/", import.meta.url));
const app = createApp(store, existsSync(webRoot) ? webRoot : undefined);
const server = app.listen(config.port, process.env.NODE_ENV === "production" ? "0.0.0.0" : "localhost", () => {
  console.log(`[api] listening on http://localhost:${config.port}`);
});

for (const signal of ["SIGINT","SIGTERM"]) process.once(signal, () => {
  server.close(async () => { await store.close?.(); process.exit(0); });
  setTimeout(() => process.exit(1), 15000).unref();
});
