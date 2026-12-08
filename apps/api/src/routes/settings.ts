import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { updateSettingsSchema } from "@showwatch/shared";
import type { ApiEnv } from "../config/env.js";
import type { AuthService } from "../services/authService.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

export function createSettingsRouter(
  prisma: PrismaClient,
  authService: AuthService,
  env: ApiEnv
) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      let settings = await prisma.appSettings.findUnique({
        where: { id: "default" },
      });
      if (!settings) {
        settings = await prisma.appSettings.create({
          data: {
            id: "default",
            alertEmail: env.ALERT_EMAIL || env.OWNER_EMAIL || "alerts@example.com",
            defaultCity: "Bengaluru",
            defaultIntervalSeconds: env.DEFAULT_CHECK_INTERVAL_SECONDS,
            emailNotificationsEnabled: true,
            stopAfterFirstAlertDefault: false,
            stopAfterTargetDateDefault: true,
            logRetentionDays: 14,
          },
        });
      }

      res.json({
        settings: {
          ...settings,
          resendConfigured: Boolean(env.RESEND_API_KEY?.trim()),
          emailFromConfigured: Boolean(env.EMAIL_FROM?.trim()),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    "/",
    validateBody(updateSettingsSchema),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = req.body as {
          alertEmail?: string;
          defaultCity?: string;
          defaultIntervalSeconds?: number;
          emailNotificationsEnabled?: boolean;
          stopAfterFirstAlertDefault?: boolean;
          stopAfterTargetDateDefault?: boolean;
          logRetentionDays?: number;
          currentPassword?: string;
          newPassword?: string;
        };

        if (body.newPassword) {
          if (!body.currentPassword) {
            res
              .status(400)
              .json({ error: "Current password is required to set a new password" });
            return;
          }
          if (!req.owner) {
            res.status(401).json({ error: "Authentication required" });
            return;
          }
          const changed = await authService.changePassword(
            req.owner.id,
            body.currentPassword,
            body.newPassword
          );
          if (!changed.ok) {
            res.status(400).json({ error: changed.error });
            return;
          }
        }

        const updated = await prisma.appSettings.upsert({
          where: { id: "default" },
          create: {
            id: "default",
            alertEmail:
              body.alertEmail ??
              env.ALERT_EMAIL ??
              env.OWNER_EMAIL ??
              "alerts@example.com",
            defaultCity: body.defaultCity ?? "Bengaluru",
            defaultIntervalSeconds:
              body.defaultIntervalSeconds ?? env.DEFAULT_CHECK_INTERVAL_SECONDS,
            emailNotificationsEnabled: body.emailNotificationsEnabled ?? true,
            stopAfterFirstAlertDefault: body.stopAfterFirstAlertDefault ?? false,
            stopAfterTargetDateDefault: body.stopAfterTargetDateDefault ?? true,
            logRetentionDays: body.logRetentionDays ?? 14,
          },
          update: {
            ...(body.alertEmail !== undefined ? { alertEmail: body.alertEmail } : {}),
            ...(body.defaultCity !== undefined ? { defaultCity: body.defaultCity } : {}),
            ...(body.defaultIntervalSeconds !== undefined
              ? { defaultIntervalSeconds: body.defaultIntervalSeconds }
              : {}),
            ...(body.emailNotificationsEnabled !== undefined
              ? { emailNotificationsEnabled: body.emailNotificationsEnabled }
              : {}),
            ...(body.stopAfterFirstAlertDefault !== undefined
              ? { stopAfterFirstAlertDefault: body.stopAfterFirstAlertDefault }
              : {}),
            ...(body.stopAfterTargetDateDefault !== undefined
              ? { stopAfterTargetDateDefault: body.stopAfterTargetDateDefault }
              : {}),
            ...(body.logRetentionDays !== undefined
              ? { logRetentionDays: body.logRetentionDays }
              : {}),
          },
        });

        res.json({
          settings: {
            ...updated,
            resendConfigured: Boolean(env.RESEND_API_KEY?.trim()),
            emailFromConfigured: Boolean(env.EMAIL_FROM?.trim()),
          },
          passwordChanged: Boolean(body.newPassword),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
