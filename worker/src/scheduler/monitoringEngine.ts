import type { PrismaClient, MonitoringStatus } from "@prisma/client";
import {
  toIsoDateOnly,
  type MonitoringAdapter,
  type MonitoringTarget,
  type Platform,
} from "@showwatch/shared";
import type { WorkerEnv } from "../config/env.js";
import type { AvailabilityProcessor } from "../detector/availabilityProcessor.js";
import type { ResendNotifier } from "../notifications/resendNotifier.js";
import type { PlatformRateLimiter } from "../rateLimit/platformLimiter.js";
import { logWorkerError, logWorkerInfo } from "../utils/logger.js";

const STALE_LOCK_MS = 5 * 60 * 1000;

export function getTodayIstDateOnly(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now); // YYYY-MM-DD
}

export function aggregateTrackerState(
  statuses: MonitoringStatus[]
): MonitoringStatus {
  if (statuses.includes("OPEN")) return "OPEN";
  if (statuses.includes("WAITING")) return "WAITING";
  if (statuses.includes("ERROR")) return "ERROR";
  if (statuses.includes("UNKNOWN")) return "UNKNOWN";
  if (statuses.includes("UNSUPPORTED")) return "UNSUPPORTED";
  return "PAUSED";
}

export class MonitoringEngine {
  private running = false;
  private activeJobs = 0;
  private stopRequested = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private lastCleanupAt = 0;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: WorkerEnv,
    private readonly adapters: Record<Platform, MonitoringAdapter>,
    private readonly rateLimiter: PlatformRateLimiter,
    private readonly processor: AvailabilityProcessor,
    private readonly notifier: ResendNotifier
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.stopRequested = false;

    logWorkerInfo("worker_starting", {
      workerName: this.env.WORKER_NAME,
      pollMs: this.env.WORKER_POLL_MS,
      maxConcurrency: this.env.WORKER_MAX_CONCURRENCY,
    });

    // Clear any stale locks owned by this worker from a previous crash
    await this.prisma.tracker.updateMany({
      where: { lockedBy: this.env.WORKER_NAME },
      data: { lockedAt: null, lockedBy: null },
    });

    await this.updateHeartbeat("RUNNING");

    this.heartbeatTimer = setInterval(() => {
      void this.updateHeartbeat("RUNNING");
    }, 30_000);

    await this.runTick();
    this.scheduleNextPoll();
  }

  private scheduleNextPoll(): void {
    if (this.stopRequested) return;
    this.pollTimer = setTimeout(async () => {
      await this.runTick();
      this.scheduleNextPoll();
    }, this.env.WORKER_POLL_MS);
  }

  async stop(): Promise<void> {
    this.stopRequested = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    // Wait briefly for in-flight jobs
    const deadline = Date.now() + 10_000;
    while (this.activeJobs > 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 200));
    }

    await this.prisma.tracker
      .updateMany({
        where: { lockedBy: this.env.WORKER_NAME },
        data: { lockedAt: null, lockedBy: null },
      })
      .catch(() => undefined);

    await this.updateHeartbeat("STOPPED").catch(() => undefined);
    this.running = false;
    logWorkerInfo("worker_stopped", { workerName: this.env.WORKER_NAME });
  }

  async updateHeartbeat(
    status: "RUNNING" | "STOPPED" | "CRON_IDLE"
  ): Promise<void> {
    const now = new Date();
    await this.prisma.workerHeartbeat.upsert({
      where: { workerName: this.env.WORKER_NAME },
      create: {
        workerName: this.env.WORKER_NAME,
        lastHeartbeatAt: now,
        startedAt: now,
        status,
        activeJobs: this.activeJobs,
      },
      update: {
        lastHeartbeatAt: now,
        status,
        activeJobs: this.activeJobs,
      },
    });
  }

  async runOnce(): Promise<void> {
    logWorkerInfo("worker_once_starting", {
      workerName: this.env.WORKER_NAME,
    });

    await this.prisma.tracker.updateMany({
      where: { lockedBy: this.env.WORKER_NAME },
      data: { lockedAt: null, lockedBy: null },
    });

    await this.updateHeartbeat("RUNNING");

    try {
      await this.expirePastTargetDateTrackers();
      await this.notifier.processPendingOutbox();

      let batch = 0;
      const maxBatches = 50;
      while (batch < maxBatches) {
        const dueTrackers = await this.acquireDueTrackers(
          this.env.WORKER_MAX_CONCURRENCY
        );
        if (dueTrackers.length === 0) break;

        await Promise.allSettled(
          dueTrackers.map((tracker) => this.processTracker(tracker.id))
        );
        batch++;
      }

      await this.pruneOldLogs();
    } finally {
      await this.prisma.tracker
        .updateMany({
          where: { lockedBy: this.env.WORKER_NAME },
          data: { lockedAt: null, lockedBy: null },
        })
        .catch(() => undefined);
      await this.updateHeartbeat("CRON_IDLE");
    }

    logWorkerInfo("worker_once_completed", {
      workerName: this.env.WORKER_NAME,
    });
  }

  async runTick(): Promise<void> {
    if (this.stopRequested) return;

    try {
      await this.expirePastTargetDateTrackers();
      await this.notifier.processPendingOutbox();

      const dueTrackers = await this.acquireDueTrackers(
        this.env.WORKER_MAX_CONCURRENCY
      );

      if (dueTrackers.length > 0) {
        await Promise.allSettled(
          dueTrackers.map((tracker) => this.processTracker(tracker.id))
        );
      }

      if (Date.now() - this.lastCleanupAt > 6 * 60 * 60 * 1000) {
        await this.pruneOldLogs();
        this.lastCleanupAt = Date.now();
      }
    } catch (err) {
      logWorkerError("worker_tick_error", err);
    }
  }

  private async expirePastTargetDateTrackers(): Promise<void> {
    const todayIst = getTodayIstDateOnly();
    const active = await this.prisma.tracker.findMany({
      where: { status: "ACTIVE", stopAfterTargetDate: true },
      select: { id: true, targetDate: true, dateRangeEnd: true },
    });

    for (const t of active) {
      const endDate = t.dateRangeEnd
        ? toIsoDateOnly(t.dateRangeEnd)
        : toIsoDateOnly(t.targetDate);
      if (todayIst > endDate) {
        await this.prisma.tracker.update({
          where: { id: t.id },
          data: {
            status: "EXPIRED",
            nextCheckAt: null,
            lockedAt: null,
            lockedBy: null,
          },
        });
        logWorkerInfo("tracker_expired_past_date", {
          trackerId: t.id,
          endDate,
          todayIst,
        });
      }
    }
  }

  private async acquireDueTrackers(limit: number): Promise<Array<{ id: string }>> {
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_LOCK_MS);

    const candidates = await this.prisma.tracker.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ nextCheckAt: null }, { nextCheckAt: { lte: now } }],
        AND: [
          {
            OR: [{ lockedAt: null }, { lockedAt: { lt: staleThreshold } }],
          },
        ],
      },
      orderBy: [{ nextCheckAt: "asc" }],
      take: limit,
      select: { id: true },
    });

    const acquired: Array<{ id: string }> = [];
    for (const c of candidates) {
      const claim = await this.prisma.tracker.updateMany({
        where: {
          id: c.id,
          status: "ACTIVE",
          OR: [{ lockedAt: null }, { lockedAt: { lt: staleThreshold } }],
        },
        data: {
          lockedAt: now,
          lockedBy: this.env.WORKER_NAME,
        },
      });
      if (claim.count === 1) {
        acquired.push(c);
      }
    }
    return acquired;
  }

  async processTracker(trackerId: string): Promise<void> {
    this.activeJobs++;
    const checkStartedAt = new Date();

    try {
      const tracker = await this.prisma.tracker.findUnique({
        where: { id: trackerId },
        include: {
          theatres: true,
          platforms: { where: { enabled: true } },
          platformTargets: { include: { theatre: true } },
        },
      });

      if (!tracker || tracker.status !== "ACTIVE") {
        return;
      }

      const enabledPlatforms = new Set(tracker.platforms.map((p) => p.platform));
      const targetsToCheck = tracker.platformTargets.filter((pt) =>
        enabledPlatforms.has(pt.platform)
      );

      const targetDateIso = toIsoDateOnly(tracker.targetDate);
      const dateRangeStartIso = tracker.dateRangeStart
        ? toIsoDateOnly(tracker.dateRangeStart)
        : null;
      const dateRangeEndIso = tracker.dateRangeEnd
        ? toIsoDateOnly(tracker.dateRangeEnd)
        : null;

      const CHUNK_SIZE = 4;
      for (let i = 0; i < targetsToCheck.length; i += CHUNK_SIZE) {
        const chunk = targetsToCheck.slice(i, i + CHUNK_SIZE);
        await Promise.allSettled(
          chunk.map(async (pt) => {
            if (pt.backoffUntil && pt.backoffUntil.getTime() > Date.now()) {
              return;
            }

            const adapter = this.adapters[pt.platform];
            if (!adapter) return;

            const monitoringTarget: MonitoringTarget = {
              trackerId: tracker.id,
              theatreId: pt.theatreId,
              movieTitle: tracker.movieTitle,
              city: pt.theatre.city || tracker.city,
              language: tracker.language,
              format: tracker.format,
              targetDate: targetDateIso,
              dateRangeStart: dateRangeStartIso,
              dateRangeEnd: dateRangeEndIso,
              theatreName: pt.theatre.theatreName,
              theatreLocation: pt.theatre.theatreLocation,
              platformMovieId: pt.platformMovieId,
              platformTheatreId: pt.platformTheatreId,
              verifiedBookingUrl: pt.verifiedBookingUrl,
            };

            const result = await adapter.checkAvailability(monitoringTarget);
            await this.processor.recordAndProcess(
              {
                tracker: {
                  id: tracker.id,
                  movieTitle: tracker.movieTitle,
                  city: tracker.city,
                  language: tracker.language,
                  format: tracker.format,
                  targetDate: tracker.targetDate,
                  stopAfterFirstAlert: tracker.stopAfterFirstAlert,
                },
                theatre: {
                  id: pt.theatre.id,
                  theatreName: pt.theatre.theatreName,
                },
                platformTarget: {
                  id: pt.id,
                  platform: pt.platform,
                  lastStatus: pt.lastStatus,
                  consecutiveFailures: pt.consecutiveFailures,
                },
                target: monitoringTarget,
              },
              result
            );
          })
        );
      }

      // Re-fetch updated statuses and compute nextCheckAt
      const refreshed = await this.prisma.tracker.findUnique({
        where: { id: tracker.id },
        include: { platformTargets: true },
      });

      if (refreshed) {
        const aggregate = aggregateTrackerState(
          refreshed.platformTargets.map((t) => t.lastStatus)
        );
        const stillActive = refreshed.status === "ACTIVE";
        const intervalMs =
          Math.max(60, refreshed.checkIntervalSeconds) * 1000;

        await this.prisma.tracker.update({
          where: { id: tracker.id },
          data: {
            currentState: aggregate,
            lastCheckedAt: checkStartedAt,
            nextCheckAt: stillActive
              ? new Date(Date.now() + intervalMs)
              : null,
            lockedAt: null,
            lockedBy: null,
          },
        });
      }
    } catch (err) {
      logWorkerError("tracker_processing_error", err, { trackerId });
      await this.prisma.tracker
        .update({
          where: { id: trackerId },
          data: {
            lockedAt: null,
            lockedBy: null,
            nextCheckAt: new Date(Date.now() + 120_000),
          },
        })
        .catch(() => undefined);
    } finally {
      this.activeJobs--;
    }
  }

  private async pruneOldLogs(): Promise<void> {
    const settings = await this.prisma.appSettings.findUnique({
      where: { id: "default" },
    });
    const retentionDays = settings?.logRetentionDays ?? this.env.LOG_RETENTION_DAYS;
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const res = await this.prisma.monitoringLog.deleteMany({
      where: { checkedAt: { lt: cutoff } },
    });
    if (res.count > 0) {
      logWorkerInfo("pruned_old_logs", { count: res.count, retentionDays });
    }
  }
}
