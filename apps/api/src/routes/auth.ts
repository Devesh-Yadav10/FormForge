import { Router } from "express";
import bcrypt from "bcryptjs";
import type { Store } from "../db/store.js";
import { requireAuth, signToken } from "../middleware/auth.js";
import { asyncHandler, strictLimiter, validateBody } from "../middleware/http.js";
import { loginSchema, registerSchema } from "../services/schemas.js";

export function authRoutes(store: Store): Router {
  const router = Router();

  router.post("/register", strictLimiter, validateBody(registerSchema), asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    if (await store.getUserByEmail(email)) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    let user;
    try { user = await store.createUser(email, name, passwordHash); }
    catch (err) {
      if ((err as {code?:string}).code !== "23505") throw err;
      res.status(409).json({error:"An account with this email already exists"}); return;
    }
    const publicUser = { id: user.id, email: user.email, name: user.name };
    res.status(201).json({ token: signToken(publicUser), user: publicUser });
  }));

  router.post("/login", strictLimiter, validateBody(loginSchema), asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await store.getUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const publicUser = { id: user.id, email: user.email, name: user.name };
    res.json({ token: signToken(publicUser), user: publicUser });
  }));

  router.get("/me", requireAuth, (req, res) => { res.json({ user: req.user }); });

  return router;
}
