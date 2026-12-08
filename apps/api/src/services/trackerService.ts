import type { PrismaClient, Platform } from "@prisma/client";
import type { z } from "zod";
import {
  createTrackerSchema,
  updateTrackerSchema,
  validatePlatformUrl,
} from "@showwatch/shared";
import type { ApiEnv } from "../config/env.js";
import { getPlatformCapabilities } from "./platformCapabilityService.js";

export type CreateTrackerInput = z.infer<typeof createTrackerSchema>;
export type UpdateTrackerInput = z.infer<typeof updateTrackerSchema>;

function parseDateOnlyUtc(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export class TrackerService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: ApiEnv
  ) {}

  async listTrackers() {
    return this.prisma.tracker.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        theatres: true,
        platforms: true,
        platformTargets: {
          include: {
            theatre: true,
          },
        },
        availabilityEvents: {
          orderBy: { detectedAt: "desc" },
          take: 10,
          include: { notification: true },
        },
      },
    });
  }

  async getTrackerById(id: string) {
    return this.prisma.tracker.findUnique({
      where: { id },
      include: {
        theatres: true,
        platforms: true,
        platformTargets: {
          include: { theatre: true },
        },
        monitoringLogs: {
          orderBy: { checkedAt: "desc" },
          take: 30,
          include: { theatre: true },
        },
        availabilityEvents: {
          orderBy: { detectedAt: "desc" },
          include: { notification: true, theatre: true },
        },
      },
    });
  }

  async createTracker(input: CreateTrackerInput) {
    const caps = getPlatformCapabilities(this.env);
    const capMap = new Map(caps.map((c) => [c.platform, c]));

    const uniquePlatforms = Array.from(new Set(input.platforms)) as Platform[];
    const initialLifecycle = input.enabled ? "ACTIVE" : "PAUSED";
    const initialState = input.enabled ? "WAITING" : "PAUSED";

    return this.prisma.$transaction(async (tx) => {
      const tracker = await tx.tracker.create({
        data: {
          movieTitle: input.movieTitle,
          city: input.city,
          language: input.language || null,
          format: input.format || null,
          targetDate: parseDateOnlyUtc(input.targetDate),
          dateRangeStart: input.dateRangeStart
            ? parseDateOnlyUtc(input.dateRangeStart)
            : null,
          dateRangeEnd: input.dateRangeEnd
            ? parseDateOnlyUtc(input.dateRangeEnd)
            : null,
          status: initialLifecycle,
          currentState: initialState,
          checkIntervalSeconds: input.checkIntervalSeconds,
          stopAfterTargetDate: input.stopAfterTargetDate,
          stopAfterFirstAlert: input.stopAfterFirstAlert,
          nextCheckAt: input.enabled ? new Date() : null,
        },
      });

      for (const platform of uniquePlatforms) {
        await tx.trackerPlatform.create({
          data: {
            trackerId: tracker.id,
            platform,
            enabled: true,
          },
        });
      }

      for (const tInput of input.theatres) {
        const theatre = await tx.trackerTheatre.create({
          data: {
            trackerId: tracker.id,
            theatreName: tInput.theatreName,
            theatreLocation: tInput.theatreLocation || null,
            city: tInput.city || input.city,
          },
        });

        for (const platform of uniquePlatforms) {
          const manualUrlRaw = tInput.platformUrls?.[platform];
          let verifiedBookingUrl: string | null = null;
          let mappingStatus:
            | "MANUAL_URL"
            | "UNVERIFIED"
            | "UNSUPPORTED" = "UNVERIFIED";

          if (manualUrlRaw && manualUrlRaw.trim().length > 0) {
            const check = validatePlatformUrl(manualUrlRaw, platform);
            if (!check.valid) {
              throw new Error(check.reason);
            }
            verifiedBookingUrl = check.normalizedUrl;
            mappingStatus = "MANUAL_URL";
          } else {
            const cap = capMap.get(platform);
            if (cap && cap.supportLevel === "UNSUPPORTED") {
              mappingStatus = "UNSUPPORTED";
            }
          }

          await tx.platformTarget.create({
            data: {
              trackerId: tracker.id,
              theatreId: theatre.id,
              platform,
              platformTheatreId: tInput.platformTheatreId || null,
              verifiedBookingUrl,
              mappingStatus,
              lastStatus:
                mappingStatus === "UNSUPPORTED"
                  ? "UNSUPPORTED"
                  : input.enabled
                  ? "WAITING"
                  : "PAUSED",
            },
          });
        }
      }

      return tx.tracker.findUniqueOrThrow({
        where: { id: tracker.id },
        include: {
          theatres: true,
          platforms: true,
          platformTargets: { include: { theatre: true } },
        },
      });
    });
  }

  async updateTracker(id: string, input: UpdateTrackerInput) {
    const existing = await this.prisma.tracker.findUnique({
      where: { id },
      include: { theatres: true, platforms: true },
    });
    if (!existing) return null;

    const caps = getPlatformCapabilities(this.env);
    const capMap = new Map(caps.map((c) => [c.platform, c]));

    return this.prisma.$transaction(async (tx) => {
      await tx.tracker.update({
        where: { id },
        data: {
          ...(input.movieTitle !== undefined ? { movieTitle: input.movieTitle } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.format !== undefined ? { format: input.format } : {}),
          ...(input.targetDate !== undefined
            ? { targetDate: parseDateOnlyUtc(input.targetDate) }
            : {}),
          ...(input.dateRangeStart !== undefined
            ? {
                dateRangeStart: input.dateRangeStart
                  ? parseDateOnlyUtc(input.dateRangeStart)
                  : null,
              }
            : {}),
          ...(input.dateRangeEnd !== undefined
            ? {
                dateRangeEnd: input.dateRangeEnd
                  ? parseDateOnlyUtc(input.dateRangeEnd)
                  : null,
              }
            : {}),
          ...(input.checkIntervalSeconds !== undefined
            ? { checkIntervalSeconds: input.checkIntervalSeconds }
            : {}),
          ...(input.stopAfterTargetDate !== undefined
            ? { stopAfterTargetDate: input.stopAfterTargetDate }
            : {}),
          ...(input.stopAfterFirstAlert !== undefined
            ? { stopAfterFirstAlert: input.stopAfterFirstAlert }
            : {}),
        },
      });

      const activePlatforms: Platform[] = input.platforms
        ? (Array.from(new Set(input.platforms)) as Platform[])
        : existing.platforms.filter((p) => p.enabled).map((p) => p.platform);

      if (input.platforms) {
        await tx.trackerPlatform.deleteMany({ where: { trackerId: id } });
        for (const platform of activePlatforms) {
          await tx.trackerPlatform.create({
            data: { trackerId: id, platform, enabled: true },
          });
        }
      }

      if (input.theatres || input.platforms) {
        if (input.theatres) {
          await tx.trackerTheatre.deleteMany({ where: { trackerId: id } });
          for (const tInput of input.theatres) {
            const theatre = await tx.trackerTheatre.create({
              data: {
                trackerId: id,
                theatreName: tInput.theatreName,
                theatreLocation: tInput.theatreLocation || null,
                city: tInput.city || input.city || existing.city,
              },
            });
            for (const platform of activePlatforms) {
              const manualUrlRaw = tInput.platformUrls?.[platform];
              const verifiedBookingUrl =
                manualUrlRaw && manualUrlRaw.trim() ? manualUrlRaw.trim() : null;
              const cap = capMap.get(platform);
              const mappingStatus = verifiedBookingUrl
                ? "MANUAL_URL"
                : cap?.supportLevel === "UNSUPPORTED"
                ? "UNSUPPORTED"
                : "UNVERIFIED";
              await tx.platformTarget.create({
                data: {
                  trackerId: id,
                  theatreId: theatre.id,
                  platform,
                  platformTheatreId: tInput.platformTheatreId || null,
                  verifiedBookingUrl,
                  mappingStatus,
                  lastStatus:
                    mappingStatus === "UNSUPPORTED"
                      ? "UNSUPPORTED"
                      : existing.status === "PAUSED"
                      ? "PAUSED"
                      : "WAITING",
                },
              });
            }
          }
        } else {
          // Only platforms changed; sync platformTargets for existing theatres
          await tx.platformTarget.deleteMany({
            where: { trackerId: id, platform: { notIn: activePlatforms } },
          });
          for (const theatre of existing.theatres) {
            for (const platform of activePlatforms) {
              const cap = capMap.get(platform);
              await tx.platformTarget.upsert({
                where: {
                  trackerId_theatreId_platform: {
                    trackerId: id,
                    theatreId: theatre.id,
                    platform,
                  },
                },
                create: {
                  trackerId: id,
                  theatreId: theatre.id,
                  platform,
                  mappingStatus:
                    cap?.supportLevel === "UNSUPPORTED"
                      ? "UNSUPPORTED"
                      : "UNVERIFIED",
                  lastStatus:
                    cap?.supportLevel === "UNSUPPORTED"
                      ? "UNSUPPORTED"
                      : "WAITING",
                },
                update: {},
              });
            }
          }
        }
      }

      return tx.tracker.findUniqueOrThrow({
        where: { id },
        include: {
          theatres: true,
          platforms: true,
          platformTargets: { include: { theatre: true } },
        },
      });
    });
  }

  async deleteTracker(id: string): Promise<boolean> {
    const existing = await this.prisma.tracker.findUnique({ where: { id } });
    if (!existing) return false;
    await this.prisma.tracker.delete({ where: { id } });
    return true;
  }

  async pauseTracker(id: string) {
    const existing = await this.prisma.tracker.findUnique({ where: { id } });
    if (!existing) return null;

    return this.prisma.$transaction(async (tx) => {
      await tx.platformTarget.updateMany({
        where: { trackerId: id, lastStatus: { not: "UNSUPPORTED" } },
        data: { lastStatus: "PAUSED" },
      });
      return tx.tracker.update({
        where: { id },
        data: {
          status: "PAUSED",
          currentState: "PAUSED",
          nextCheckAt: null,
          lockedAt: null,
          lockedBy: null,
        },
        include: {
          theatres: true,
          platforms: true,
          platformTargets: { include: { theatre: true } },
        },
      });
    });
  }

  async resumeTracker(id: string) {
    const existing = await this.prisma.tracker.findUnique({ where: { id } });
    if (!existing) return null;

    return this.prisma.$transaction(async (tx) => {
      await tx.platformTarget.updateMany({
        where: { trackerId: id, lastStatus: "PAUSED" },
        data: { lastStatus: "WAITING", backoffUntil: null, consecutiveFailures: 0 },
      });
      return tx.tracker.update({
        where: { id },
        data: {
          status: "ACTIVE",
          currentState: "WAITING",
          nextCheckAt: new Date(),
          lockedAt: null,
          lockedBy: null,
        },
        include: {
          theatres: true,
          platforms: true,
          platformTargets: { include: { theatre: true } },
        },
      });
    });
  }
}
