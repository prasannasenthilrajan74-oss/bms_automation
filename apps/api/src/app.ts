import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import type { PrismaClient } from "@prisma/client";
import type { ApiEnv } from "./config/env.js";
import { AuthService } from "./services/authService.js";
import { TrackerService } from "./services/trackerService.js";
import { createRequireAuth } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createAuthRouter } from "./routes/auth.js";
import { createTrackersRouter } from "./routes/trackers.js";
import { createPlatformsRouter } from "./routes/platforms.js";
import { createMonitoringRouter } from "./routes/monitoring.js";
import { createNotificationsRouter } from "./routes/notifications.js";
import { createSettingsRouter } from "./routes/settings.js";

export interface AppDependencies {
  prisma: PrismaClient;
  env: ApiEnv;
}

export function createApp({ prisma, env }: AppDependencies) {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("CORS origin not allowed"));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());

  if (env.NODE_ENV !== "test") {
    app.use(
      "/api",
      rateLimit({
        windowMs: 60 * 1000,
        max: 180,
        standardHeaders: true,
        legacyHeaders: false,
      })
    );
  }

  const authService = new AuthService(prisma, env);
  const trackerService = new TrackerService(prisma, env);
  const requireAuth = createRequireAuth(authService, env);

  // Public health check for Render & uptime probes
  const healthHandler = async (_req: express.Request, res: express.Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", service: "showwatch-api", ts: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: "degraded", database: "unreachable" });
    }
  };
  app.get("/health", healthHandler);
  app.get("/api/health", healthHandler);

  // Auth routes (login/logout public, /me protected)
  app.use("/api/auth", createAuthRouter(authService, requireAuth, env));

  // Protected private API routes
  app.use("/api/trackers", requireAuth, createTrackersRouter(trackerService));
  app.use("/api/platforms", requireAuth, createPlatformsRouter(prisma, env));
  app.use("/api/monitoring", requireAuth, createMonitoringRouter(prisma));
  app.use("/api/notifications", requireAuth, createNotificationsRouter(prisma));
  app.use("/api/settings", requireAuth, createSettingsRouter(prisma, authService, env));

  app.use((_req, res) => {
    res.status(404).json({ error: "Endpoint not found" });
  });

  app.use(errorHandler);

  return { app, authService, trackerService };
}
