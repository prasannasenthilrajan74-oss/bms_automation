import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";
import type { ApiEnv } from "../config/env.js";

const BCRYPT_ROUNDS = 12;

export function hashSessionToken(rawToken: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawToken).digest("hex");
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export class AuthService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: ApiEnv
  ) {}

  async ensureBootstrapOwner(): Promise<void> {
    const existingCount = await this.prisma.owner.count();
    if (existingCount === 0 && this.env.OWNER_EMAIL && this.env.OWNER_PASSWORD) {
      const passwordHash = await hashPassword(this.env.OWNER_PASSWORD);
      await this.prisma.owner.create({
        data: {
          email: this.env.OWNER_EMAIL.toLowerCase().trim(),
          passwordHash,
        },
      });
    }

    const existingSettings = await this.prisma.appSettings.findUnique({
      where: { id: "default" },
    });
    if (!existingSettings) {
      await this.prisma.appSettings.create({
        data: {
          id: "default",
          alertEmail:
            this.env.ALERT_EMAIL ||
            this.env.OWNER_EMAIL ||
            "alerts@example.com",
          defaultCity: "Bengaluru",
          defaultIntervalSeconds: this.env.DEFAULT_CHECK_INTERVAL_SECONDS,
          emailNotificationsEnabled: true,
          stopAfterFirstAlertDefault: false,
          stopAfterTargetDateDefault: true,
          logRetentionDays: 14,
        },
      });
    }
  }

  async login(
    email: string,
    password: string
  ): Promise<{
    rawToken: string;
    expiresAt: Date;
    owner: { id: string; email: string };
  } | null> {
    const normalizedEmail = email.toLowerCase().trim();
    const owner = await this.prisma.owner.findUnique({
      where: { email: normalizedEmail },
    });
    if (!owner) {
      // Constant-time mitigation against user enumeration
      await bcrypt.compare(password, "$2b$12$invalidhashinvalidhashinvalidhashinv");
      return null;
    }

    const valid = await verifyPassword(password, owner.passwordHash);
    if (!valid) {
      return null;
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashSessionToken(rawToken, this.env.SESSION_SECRET);
    const expiresAt = new Date(
      Date.now() + this.env.SESSION_TTL_HOURS * 60 * 60 * 1000
    );

    await this.prisma.session.create({
      data: {
        tokenHash,
        ownerId: owner.id,
        expiresAt,
      },
    });

    // Opportunistic cleanup of expired sessions
    await this.prisma.session.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });

    return {
      rawToken,
      expiresAt,
      owner: { id: owner.id, email: owner.email },
    };
  }

  async verifySessionToken(
    rawToken: string
  ): Promise<{ sessionId: string; owner: { id: string; email: string } } | null> {
    if (!rawToken || rawToken.length < 32) return null;
    const tokenHash = hashSessionToken(rawToken, this.env.SESSION_SECRET);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { owner: { select: { id: true, email: true } } },
    });

    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.session
        .delete({ where: { id: session.id } })
        .catch(() => undefined);
      return null;
    }

    // Update lastSeenAt periodically (throttle to avoid excessive writes)
    if (Date.now() - session.lastSeenAt.getTime() > 5 * 60 * 1000) {
      await this.prisma.session
        .update({
          where: { id: session.id },
          data: { lastSeenAt: new Date() },
        })
        .catch(() => undefined);
    }

    return { sessionId: session.id, owner: session.owner };
  }

  async logout(rawToken: string): Promise<void> {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken, this.env.SESSION_SECRET);
    await this.prisma.session.deleteMany({ where: { tokenHash } });
  }

  async changePassword(
    ownerId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const owner = await this.prisma.owner.findUnique({ where: { id: ownerId } });
    if (!owner) return { ok: false, error: "Owner account not found" };
    const valid = await verifyPassword(currentPassword, owner.passwordHash);
    if (!valid) return { ok: false, error: "Current password is incorrect" };
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.owner.update({
      where: { id: ownerId },
      data: { passwordHash },
    });
    return { ok: true };
  }
}
