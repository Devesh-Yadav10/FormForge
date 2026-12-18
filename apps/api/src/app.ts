import express from "express";
import cors from "cors";
import { config } from "./config.js";
import type { Store } from "./db/store.js";
import { apiLimiter, errorHandler } from "./middleware/http.js";
import { authRoutes } from "./routes/auth.js";
import { formRoutes } from "./routes/forms.js";
import { runtimeRoutes } from "./routes/runtime.js";

export function createApp(store: Store, webRoot?: string): express.Express {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use("/api", (_req,res,next) => { res.set("Cache-Control","no-store"); next(); });
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "1mb" }));
  app.use(apiLimiter);

  app.get("/health", async (_req, res) => {
    try { await store.ping?.(); res.json({ ok: true, service: "formforge" }); }
    catch { res.status(503).json({ ok: false }); }
  });
  app.use("/api/auth", authRoutes(store));
  app.use("/api/forms", formRoutes(store));
  app.use("/api", runtimeRoutes(store));

  if (webRoot) {
    app.use(express.static(webRoot));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req,res) => res.sendFile("index.html", {root:webRoot}));
  }
  app.use((_req, res) => { res.status(404).json({ error: "Route not found" }); });
  app.use(errorHandler);
  return app;
}
