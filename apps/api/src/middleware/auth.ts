import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "../services/authService.js";
import type { ApiEnv } from "../config/env.js";

export interface AuthenticatedRequest extends Request {
  owner?: { id: string; email: string };
  sessionId?: string;
}

export function createRequireAuth(authService: AuthService, env: ApiEnv) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const rawToken = req.cookies?.[env.COOKIE_NAME] as string | undefined;
      if (!rawToken) {
        res.status(401).json({ error: "Authentication required" });
        return;
      }

      const verified = await authService.verifySessionToken(rawToken);
      if (!verified) {
        res.clearCookie(env.COOKIE_NAME, {
          httpOnly: true,
          sameSite: env.COOKIE_CROSS_SITE ? "none" : "lax",
          secure: env.NODE_ENV === "production" || env.COOKIE_CROSS_SITE,
          path: "/",
        });
        res.status(401).json({ error: "Session expired or invalid" });
        return;
      }

      req.owner = verified.owner;
      req.sessionId = verified.sessionId;
      next();
    } catch (err) {
      next(err);
    }
  };
}
