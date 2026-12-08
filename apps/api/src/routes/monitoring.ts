import { Router } from "express";
import type { PrismaClient, Platform, MonitoringStatus } from "@prisma/client";
import { PLATFORMS } from "@showwatch/shared";

export function createMonitoringRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/status", async (_req, res, next) => {
    try {
      const [trackers, heartbeat, recentEvents, latestLogs] = await Promise.all([
        prisma.tracker.findMany({
          include: {
            theatres: true,
            platforms: true,
            platformTargets: true,
          },
        }),
        prisma.workerHeartbeat.findFirst({
          orderBy: { lastHeartbeatAt: "desc" },
        }),
        prisma.availabilityEvent.findMany({
          orderBy: { detectedAt: "desc" },
          take: 5,
          include: {
            tracker: { select: { movieTitle: true, city: true } },
            theatre: { select: { theatreName: true } },
            notification: true,
          },
        }),
        prisma.monitoringLog.findMany({
          orderBy: { checkedAt: "desc" },
          take: 20,
        }),
      ]);

      const activeTrackers = trackers.filter((t) => t.status === "ACTIVE");
      const pausedTrackers = trackers.filter((t) => t.status === "PAUSED");
      const openTrackers = trackers.filter((t) => t.currentState === "OPEN");

      const uniqueMovies = new Set(
        activeTrackers.map((t) => t.movieTitle.toLowerCase())
      );
      const uniqueTheatres = new Set(
        activeTrackers.flatMap((t) =>
          t.theatres.map((th) => th.theatreName.toLowerCase())
        )
      );

      const lastCheckedDates = trackers
        .map((t) => t.lastCheckedAt)
        .filter((d): d is Date => d !== null);
      const nextCheckDates = activeTrackers
        .map((t) => t.nextCheckAt)
        .filter((d): d is Date => d !== null);

      const lastCheck =
        lastCheckedDates.length > 0
          ? new Date(Math.max(...lastCheckedDates.map((d) => d.getTime())))
          : null;
      const nextCheck =
        nextCheckDates.length > 0
          ? new Date(Math.min(...nextCheckDates.map((d) => d.getTime())))
          : null;

      const heartbeatAgeSeconds = heartbeat
        ? Math.floor((Date.now() - heartbeat.lastHeartbeatAt.getTime()) / 1000)
        : null;
      const workerHealthy =
        heartbeat !== null &&
        heartbeatAgeSeconds !== null &&
        ((heartbeat.status === "RUNNING" && heartbeatAgeSeconds <= 90) ||
          (heartbeat.status === "CRON_IDLE" && heartbeatAgeSeconds <= 45 * 60));

      const platformSummary = PLATFORMS.map((platform) => {
        const targets = trackers.flatMap((t) =>
          t.platformTargets.filter((pt) => pt.platform === platform)
        );
        return {
          platform,
          totalTargets: targets.length,
          open: targets.filter((t) => t.lastStatus === "OPEN").length,
          waiting: targets.filter((t) => t.lastStatus === "WAITING").length,
          error: targets.filter((t) => t.lastStatus === "ERROR").length,
          unknown: targets.filter((t) => t.lastStatus === "UNKNOWN").length,
          unsupported: targets.filter((t) => t.lastStatus === "UNSUPPORTED").length,
        };
      });

      res.json({
        summary: {
          activeTrackers: activeTrackers.length,
          pausedTrackers: pausedTrackers.length,
          totalTrackers: trackers.length,
          openBookings: openTrackers.length,
          moviesMonitored: uniqueMovies.size,
          theatresMonitored: uniqueTheatres.size,
          lastSuccessfulCheck: lastCheck?.toISOString() ?? null,
          nextScheduledCheck: nextCheck?.toISOString() ?? null,
        },
        workerHealth: {
          healthy: workerHealthy,
          status: heartbeat?.status ?? "OFFLINE",
          workerName: heartbeat?.workerName ?? null,
          lastHeartbeatAt: heartbeat?.lastHeartbeatAt.toISOString() ?? null,
          heartbeatAgeSeconds,
          activeJobs: heartbeat?.activeJobs ?? 0,
        },
        platformSummary,
        recentEvents,
        recentLogsCount: latestLogs.length,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/logs", async (req, res, next) => {
    try {
      const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200);
      const platform = req.query.platform as Platform | undefined;
      const status = req.query.status as MonitoringStatus | undefined;
      const trackerId = req.query.trackerId as string | undefined;

      const logs = await prisma.monitoringLog.findMany({
        where: {
          ...(platform && PLATFORMS.includes(platform) ? { platform } : {}),
          ...(status ? { status } : {}),
          ...(trackerId ? { trackerId } : {}),
        },
        orderBy: { checkedAt: "desc" },
        take: limit,
        include: {
          tracker: { select: { id: true, movieTitle: true, city: true } },
          theatre: { select: { id: true, theatreName: true } },
        },
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  router.get("/history", async (req, res, next) => {
    try {
      const limit = Math.min(Number(req.query.limit ?? 50) || 50, 200);
      const events = await prisma.availabilityEvent.findMany({
        orderBy: { detectedAt: "desc" },
        take: limit,
        include: {
          tracker: {
            select: {
              id: true,
              movieTitle: true,
              city: true,
              language: true,
              format: true,
            },
          },
          theatre: { select: { id: true, theatreName: true, theatreLocation: true } },
          notification: true,
        },
      });
      res.json({ history: events });
    } catch (err) {
      next(err);
    }
  });

  router.get("/health", async (_req, res, next) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const heartbeat = await prisma.workerHeartbeat.findFirst({
        orderBy: { lastHeartbeatAt: "desc" },
      });
      const heartbeatAgeSeconds = heartbeat
        ? Math.floor((Date.now() - heartbeat.lastHeartbeatAt.getTime()) / 1000)
        : null;
      const healthy =
        heartbeat !== null &&
        heartbeatAgeSeconds !== null &&
        ((heartbeat.status === "RUNNING" && heartbeatAgeSeconds <= 90) ||
          (heartbeat.status === "CRON_IDLE" && heartbeatAgeSeconds <= 45 * 60));

      res.json({
        database: "ok",
        worker: {
          healthy,
          status: heartbeat?.status ?? "OFFLINE",
          workerName: heartbeat?.workerName ?? null,
          lastHeartbeatAt: heartbeat?.lastHeartbeatAt.toISOString() ?? null,
          heartbeatAgeSeconds,
          activeJobs: heartbeat?.activeJobs ?? 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
