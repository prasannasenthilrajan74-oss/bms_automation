import { Router } from "express";
import rateLimit from "express-rate-limit";
import { loginSchema } from "@showwatch/shared";
import type { AuthService } from "../services/authService.js";
import type { ApiEnv } from "../config/env.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

export function createAuthRouter(
  authService: AuthService,
  requireAuth: ReturnType<typeof import("../middleware/auth.js").createRequireAuth>,
  env: ApiEnv
) {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === "test" ? 1000 : 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many login attempts. Please try again in 15 minutes." },
  });

  router.post(
    "/login",
    loginLimiter,
    validateBody(loginSchema),
    async (req, res, next) => {
      try {
        const { email, password } = req.body as {
          email: string;
          password: string;
        };
        const result = await authService.login(email, password);
        if (!result) {
          res.status(401).json({ error: "Invalid email or password" });
          return;
        }

        res.cookie(env.COOKIE_NAME, result.rawToken, {
          httpOnly: true,
          sameSite: env.COOKIE_CROSS_SITE ? "none" : "lax",
          secure: env.NODE_ENV === "production" || env.COOKIE_CROSS_SITE,
          path: "/",
          expires: result.expiresAt,
        });

        res.json({
          owner: result.owner,
          expiresAt: result.expiresAt.toISOString(),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post("/logout", async (req, res, next) => {
    try {
      const rawToken = req.cookies?.[env.COOKIE_NAME] as string | undefined;
      if (rawToken) {
        await authService.logout(rawToken);
      }
      res.clearCookie(env.COOKIE_NAME, {
        httpOnly: true,
        sameSite: env.COOKIE_CROSS_SITE ? "none" : "lax",
        secure: env.NODE_ENV === "production" || env.COOKIE_CROSS_SITE,
        path: "/",
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ owner: req.owner });
  });

  return router;
}
