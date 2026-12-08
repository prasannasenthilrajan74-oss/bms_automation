import { Resend } from "resend";
import type { PrismaClient } from "@prisma/client";
import { buildOpeningEmail, type OpeningEmailParams } from "./emailTemplate.js";
import { logWorkerError, logWorkerInfo } from "../utils/logger.js";

export interface EmailSendRequest {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export interface EmailSendResponse {
  ok: boolean;
  messageId?: string;
  error?: string;
  ambiguousTimeout?: boolean;
}

export interface EmailTransport {
  send(req: EmailSendRequest): Promise<EmailSendResponse>;
}

export class ResendEmailTransport implements EmailTransport {
  private readonly client: Resend;

  constructor(apiKey: string) {
    this.client = new Resend(apiKey);
  }

  async send(req: EmailSendRequest): Promise<EmailSendResponse> {
    try {
      const result = await this.client.emails.send(
        {
          from: req.from,
          to: [req.to],
          subject: req.subject,
          html: req.html,
          text: req.text,
        },
        {
          idempotencyKey: req.idempotencyKey,
        }
      );

      if (result.error) {
        return {
          ok: false,
          error: result.error.message || "Resend API rejected email",
        };
      }

      return {
        ok: true,
        messageId: result.data?.id,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTimeout = /timeout|abort|econnreset|etimedout/i.test(msg);
      return {
        ok: false,
        error: msg,
        ambiguousTimeout: isTimeout,
      };
    }
  }
}

const MAX_EMAIL_ATTEMPTS = 5;

export function computeRetryDelayMs(attemptCount: number): number {
  const baseMs = 15_000;
  return Math.min(baseMs * Math.pow(2, Math.max(0, attemptCount - 1)), 15 * 60_000);
}

export class ResendNotifier {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly transport: EmailTransport | null,
    private readonly emailFrom: string | undefined
  ) {}

  async dispatchNotification(
    notificationId: string,
    emailParams: OpeningEmailParams
  ): Promise<{ sent: boolean; messageId?: string; error?: string }> {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
      include: { availabilityEvent: true },
    });
    if (!notification) {
      return { sent: false, error: "Notification record not found" };
    }
    if (notification.deliveryStatus === "SENT") {
      return { sent: true, messageId: notification.providerMessageId ?? undefined };
    }
    if (!this.transport || !this.emailFrom) {
      const errMsg = "RESEND_API_KEY or EMAIL_FROM is not configured";
      await this.prisma.$transaction([
        this.prisma.notification.update({
          where: { id: notificationId },
          data: {
            deliveryStatus: "FAILED",
            attemptCount: { increment: 1 },
            lastError: errMsg,
          },
        }),
        this.prisma.availabilityEvent.update({
          where: { id: notification.availabilityEventId },
          data: { processingState: "EMAIL_FAILED" },
        }),
      ]);
      return { sent: false, error: errMsg };
    }

    const built = buildOpeningEmail(emailParams);
    const nextAttempt = notification.attemptCount + 1;

    await this.prisma.availabilityEvent.update({
      where: { id: notification.availabilityEventId },
      data: { processingState: "EMAIL_PENDING" },
    });

    const sendRes = await this.transport.send({
      to: notification.recipientEmail,
      from: this.emailFrom,
      subject: built.subject,
      html: built.html,
      text: built.text,
      idempotencyKey: notification.availabilityEvent.eventKey,
    });

    if (sendRes.ok) {
      await this.prisma.$transaction([
        this.prisma.notification.update({
          where: { id: notificationId },
          data: {
            deliveryStatus: "SENT",
            providerMessageId: sendRes.messageId ?? null,
            attemptCount: nextAttempt,
            sentAt: new Date(),
            lastError: null,
            nextRetryAt: null,
          },
        }),
        this.prisma.availabilityEvent.update({
          where: { id: notification.availabilityEventId },
          data: { processingState: "EMAIL_SENT" },
        }),
      ]);
      logWorkerInfo("notification_sent", {
        notificationId,
        recipient: notification.recipientEmail,
        messageId: sendRes.messageId,
      });
      return { sent: true, messageId: sendRes.messageId };
    }

    // Handle ambiguous timeouts conservatively: rely on Resend's idempotencyKey and longer retry delay
    const retryAllowed = nextAttempt < MAX_EMAIL_ATTEMPTS;
    const retryDelay = sendRes.ambiguousTimeout
      ? Math.max(computeRetryDelayMs(nextAttempt), 60_000)
      : computeRetryDelayMs(nextAttempt);

    await this.prisma.$transaction([
      this.prisma.notification.update({
        where: { id: notificationId },
        data: {
          deliveryStatus: "FAILED",
          attemptCount: nextAttempt,
          lastError: sendRes.error ?? "Unknown provider failure",
          nextRetryAt: retryAllowed ? new Date(Date.now() + retryDelay) : null,
        },
      }),
      this.prisma.availabilityEvent.update({
        where: { id: notification.availabilityEventId },
        data: { processingState: "EMAIL_FAILED" },
      }),
    ]);

    logWorkerError("notification_delivery_failed", sendRes.error, {
      notificationId,
      attempt: nextAttempt,
      retryAllowed,
    });

    return { sent: false, error: sendRes.error };
  }

  async processPendingOutbox(): Promise<void> {
    const now = new Date();
    const pending = await this.prisma.notification.findMany({
      where: {
        OR: [
          { deliveryStatus: "PENDING" },
          {
            deliveryStatus: "FAILED",
            attemptCount: { lt: MAX_EMAIL_ATTEMPTS },
            nextRetryAt: { lte: now },
          },
        ],
      },
      take: 10,
      include: {
        availabilityEvent: {
          include: {
            tracker: true,
            theatre: true,
          },
        },
      },
    });

    for (const item of pending) {
      const ev = item.availabilityEvent;
      await this.dispatchNotification(item.id, {
        movieTitle: ev.tracker.movieTitle,
        theatreName: ev.theatre.theatreName,
        city: ev.tracker.city,
        platform: ev.platform,
        showDate: ev.targetDate.toISOString().slice(0, 10),
        language: ev.tracker.language,
        format: ev.tracker.format,
        detectedAt: ev.detectedAt,
        bookingUrl: ev.bookingUrl,
        isDeepLink: true,
      });
    }
  }
}
