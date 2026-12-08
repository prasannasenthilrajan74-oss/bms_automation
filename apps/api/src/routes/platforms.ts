import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import {
  PLATFORMS,
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
  getKnownTheatresForCity,
} from "@showwatch/shared";
import type { ApiEnv } from "../config/env.js";
import {
  getPlatformCapabilities,
  inspectManualPlatformUrl,
} from "../services/platformCapabilityService.js";
import { validateBody } from "../middleware/validate.js";

const validateUrlSchema = z.object({
  platform: z.enum(PLATFORMS),
  url: z.string().trim().url().max(1000),
});

export function createPlatformsRouter(prisma: PrismaClient, env: ApiEnv) {
  const router = Router();

  router.get("/", (_req, res) => {
    const capabilities = getPlatformCapabilities(env);
    res.json({
      platforms: PLATFORMS.map((p) => ({
        platform: p,
        displayName: PLATFORM_DISPLAY_NAMES[p],
        baseUrl: PLATFORM_BASE_URLS[p],
        capability: capabilities.find((c) => c.platform === p),
      })),
    });
  });

  router.get("/capabilities", (_req, res) => {
    res.json({ capabilities: getPlatformCapabilities(env) });
  });

  router.get("/theatres", (req, res) => {
    const city = String(req.query.city || "Chennai");
    const theatres = getKnownTheatresForCity(city);
    res.json({ city, theatres });
  });

  router.get("/status", async (_req, res, next) => {
    try {
      const capabilities = getPlatformCapabilities(env);
      const targets = await prisma.platformTarget.findMany({
        select: {
          platform: true,
          lastStatus: true,
          lastCheckedAt: true,
          consecutiveFailures: true,
        },
      });
      const recentLogs = await prisma.monitoringLog.findMany({
        orderBy: { checkedAt: "desc" },
        take: 100,
        select: {
          platform: true,
          status: true,
          checkedAt: true,
          responseTimeMs: true,
          errorMessage: true,
        },
      });

      const statusList = capabilities.map((cap) => {
        const pTargets = targets.filter((t) => t.platform === cap.platform);
        const pLogs = recentLogs.filter((l) => l.platform === cap.platform);
        const latestLog = pLogs[0] ?? null;
        return {
          ...cap,
          targetCount: pTargets.length,
          openCount: pTargets.filter((t) => t.lastStatus === "OPEN").length,
          waitingCount: pTargets.filter((t) => t.lastStatus === "WAITING").length,
          errorCount: pTargets.filter((t) => t.lastStatus === "ERROR").length,
          lastCheckedAt: latestLog?.checkedAt ?? null,
          lastStatus: latestLog?.status ?? (cap.supportLevel === "UNSUPPORTED" ? "UNSUPPORTED" : null),
          lastResponseTimeMs: latestLog?.responseTimeMs ?? null,
          lastError: latestLog?.errorMessage ?? null,
        };
      });

      res.json({ platforms: statusList });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/validate-url",
    validateBody(validateUrlSchema),
    async (req, res, next) => {
      try {
        const { platform, url } = req.body as z.infer<typeof validateUrlSchema>;
        const result = await inspectManualPlatformUrl(url, platform);
        if (!result.valid) {
          res.status(400).json(result);
          return;
        }
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
