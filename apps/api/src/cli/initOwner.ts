import "dotenv/config";
import { prisma } from "../db/prisma.js";
import { hashPassword } from "../services/authService.js";
import { env } from "../config/env.js";

async function main() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;

  if (!email || !password) {
    console.error("OWNER_EMAIL and OWNER_PASSWORD environment variables must be set.");
    process.exit(1);
  }

  if (password.length < 10) {
    console.error("OWNER_PASSWORD must be at least 10 characters long.");
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const existing = await prisma.owner.findUnique({ where: { email } });

  if (existing) {
    await prisma.owner.update({
      where: { id: existing.id },
      data: { passwordHash },
    });
    console.log(`Updated owner credentials for ${email}`);
  } else {
    await prisma.owner.create({
      data: { email, passwordHash },
    });
    console.log(`Created owner account for ${email}`);
  }

  await prisma.appSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      alertEmail: env.ALERT_EMAIL || email,
      defaultCity: "Bengaluru",
      defaultIntervalSeconds: env.DEFAULT_CHECK_INTERVAL_SECONDS,
      emailNotificationsEnabled: true,
      stopAfterFirstAlertDefault: false,
      stopAfterTargetDateDefault: true,
      logRetentionDays: 14,
    },
    update: {},
  });
}

main()
  .catch((err) => {
    console.error("Owner initialization failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
