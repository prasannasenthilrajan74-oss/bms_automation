import { Prisma, type PrismaClient } from "@prisma/client";
import {
  PLATFORM_BASE_URLS,
  buildAvailabilityEventKey,
  toIsoDateOnly,
  type AvailabilityResult,
  type MonitoringTarget,
  type Platform,
} from "@showwatch/shared";
import { buildOpeningEmail } from "../notifications/emailTemplate.js";
import type { ResendNotifier } from "../notifications/resendNotifier.js";
import { computeBackoffSeconds } from "../rateLimit/platformLimiter.js";
import { logWorkerInfo } from "../utils/logger.js";

export interface TargetCheckContext {
  tracker: {
    id: string;
    movieTitle: string;
    city: string;
    language: string | null;
    format: string | null;
    targetDate: Date;
    stopAfterFirstAlert: boolean;
  };
  theatre: {
    id: string;
    theatreName: string;
  };
  platformTarget: {
    id: string;
    platform: Platform;
    lastStatus: string;
    consecutiveFailures: number;
  };
  target: MonitoringTarget;
}

export class AvailabilityProcessor {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly notifier: ResendNotifier,
    private readonly fallbackAlertEmail: string | undefined
  ) {}

  async recordAndProcess(
    ctx: TargetCheckContext,
    result: AvailabilityResult
  ): Promise<{ newOpeningRecorded: boolean; emailDispatched: boolean }> {
    const now = new Date();
    const mappedStatus =
      result.supportLevel === "UNSUPPORTED" && !result.supported
        ? "UNSUPPORTED"
        : result.status;

    const isError = mappedStatus === "ERROR";
    const nextFailures = isError
      ? ctx.platformTarget.consecutiveFailures + 1
      : 0;
    const backoffUntil =
      isError && result.isTemporaryError
        ? new Date(
            now.getTime() +
              computeBackoffSeconds(nextFailures, Boolean(result.rateLimited)) *
                1000
          )
        : null;

    await this.prisma.monitoringLog.create({
      data: {
        trackerId: ctx.tracker.id,
        platform: ctx.platformTarget.platform,
        theatreId: ctx.theatre.id,
        checkedAt: now,
        status: mappedStatus,
        responseTimeMs: Math.max(0, Math.round(result.responseTimeMs)),
        errorMessage: result.errorMessage ?? null,
        evidenceReference: result.evidenceReference,
      },
    });

    await this.prisma.platformTarget.update({
      where: { id: ctx.platformTarget.id },
      data: {
        lastStatus: mappedStatus,
        lastCheckedAt: now,
        consecutiveFailures: nextFailures,
        backoffUntil,
        ...(result.resolvedPlatformMovieId
          ? { platformMovieId: result.resolvedPlatformMovieId }
          : {}),
        ...(result.resolvedPlatformTheatreId
          ? { platformTheatreId: result.resolvedPlatformTheatreId }
          : {}),
        ...(result.bookingUrl && result.isDeepLink
          ? { verifiedBookingUrl: result.bookingUrl, mappingStatus: "VERIFIED" }
          : {}),
      },
    });

    // Only transition & alert when reliable evidence confirms OPEN
    if (result.status !== "OPEN" || result.matchedShowtimes.length === 0) {
      return { newOpeningRecorded: false, emailDispatched: false };
    }

    const targetDateIso = toIsoDateOnly(ctx.tracker.targetDate);
    const eventKey = buildAvailabilityEventKey({
      trackerId: ctx.tracker.id,
      platform: ctx.platformTarget.platform,
      theatreId: ctx.theatre.id,
      targetDate: targetDateIso,
    });

    const settings = await this.prisma.appSettings.findUnique({
      where: { id: "default" },
    });
    const emailEnabled = settings?.emailNotificationsEnabled ?? true;
    const recipientEmail =
      settings?.alertEmail || this.fallbackAlertEmail || "";

    const bookingUrl =
      result.bookingUrl ?? PLATFORM_BASE_URLS[ctx.platformTarget.platform];

    const emailDraft = buildOpeningEmail({
      movieTitle: ctx.tracker.movieTitle,
      theatreName: ctx.theatre.theatreName,
      city: ctx.tracker.city,
      platform: ctx.platformTarget.platform,
      showDate: targetDateIso,
      language: ctx.tracker.language,
      format: ctx.tracker.format,
      detectedAt: now,
      bookingUrl,
      isDeepLink: result.isDeepLink,
    });

    let createdNotificationId: string | null = null;
    let newOpeningRecorded = false;

    try {
      await this.prisma.$transaction(async (tx) => {
        const existingEvent = await tx.availabilityEvent.findUnique({
          where: { eventKey },
        });
        if (existingEvent) {
          return;
        }

        const shouldSendEmail = emailEnabled && Boolean(recipientEmail);
        const event = await tx.availabilityEvent.create({
          data: {
            trackerId: ctx.tracker.id,
            platform: ctx.platformTarget.platform,
            theatreId: ctx.theatre.id,
            targetDate: new Date(`${targetDateIso}T00:00:00.000Z`),
            previousStatus: ctx.platformTarget.lastStatus as
              | "WAITING"
              | "OPEN"
              | "UNKNOWN"
              | "ERROR"
              | "PAUSED"
              | "UNSUPPORTED",
            newStatus: "OPEN",
            detectedAt: now,
            bookingUrl: emailDraft.safeBookingUrl,
            eventKey,
            processingState: shouldSendEmail ? "EMAIL_PENDING" : "EMAIL_SKIPPED",
          },
        });
        newOpeningRecorded = true;

        if (shouldSendEmail) {
          const notif = await tx.notification.create({
            data: {
              availabilityEventId: event.id,
              recipientEmail,
              subject: emailDraft.subject,
              deliveryStatus: "PENDING",
            },
          });
          createdNotificationId = notif.id;
        }

        if (ctx.tracker.stopAfterFirstAlert) {
          await tx.tracker.update({
            where: { id: ctx.tracker.id },
            data: {
              status: "COMPLETED",
              currentState: "OPEN",
              nextCheckAt: null,
            },
          });
        }
      });
    } catch (err) {
      // Unique constraint violation on eventKey means a concurrent worker already handled this opening
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return { newOpeningRecorded: false, emailDispatched: false };
      }
      throw err;
    }

    if (newOpeningRecorded) {
      logWorkerInfo("opening_detected", {
        trackerId: ctx.tracker.id,
        platform: ctx.platformTarget.platform,
        theatre: ctx.theatre.theatreName,
        eventKey,
      });
    }

    if (createdNotificationId) {
      const dispatch = await this.notifier.dispatchNotification(
        createdNotificationId,
        {
          movieTitle: ctx.tracker.movieTitle,
          theatreName: ctx.theatre.theatreName,
          city: ctx.tracker.city,
          platform: ctx.platformTarget.platform,
          showDate: targetDateIso,
          language: ctx.tracker.language,
          format: ctx.tracker.format,
          detectedAt: now,
          bookingUrl,
          isDeepLink: result.isDeepLink,
        }
      );
      return { newOpeningRecorded, emailDispatched: dispatch.sent };
    }

    return { newOpeningRecorded, emailDispatched: false };
  }
}
