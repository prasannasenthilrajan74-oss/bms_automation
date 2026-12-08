import { PrismaClient } from "@prisma/client";
import { workerEnv } from "./config/env.js";
import { createAdapterRegistry } from "./adapters/index.js";
import {
  ResendEmailTransport,
  ResendNotifier,
} from "./notifications/resendNotifier.js";
import { PlatformRateLimiter } from "./rateLimit/platformLimiter.js";
import { AvailabilityProcessor } from "./detector/availabilityProcessor.js";
import { MonitoringEngine } from "./scheduler/monitoringEngine.js";
import { logWorkerError, logWorkerInfo } from "./utils/logger.js";

async function main() {
  const prisma = new PrismaClient({
    log: workerEnv.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

  await prisma.$connect();
  logWorkerInfo("worker_db_connected");

  const adapters = createAdapterRegistry(workerEnv);
  const rateLimiter = new PlatformRateLimiter({
    BOOKMYSHOW: adapters.BOOKMYSHOW.getCapability().rateLimitPerMinute,
    PVR_INOX: adapters.PVR_INOX.getCapability().rateLimitPerMinute,
    DISTRICT: adapters.DISTRICT.getCapability().rateLimitPerMinute,
    TICKETNEW: adapters.TICKETNEW.getCapability().rateLimitPerMinute,
  });

  const transport = workerEnv.RESEND_API_KEY?.trim()
    ? new ResendEmailTransport(workerEnv.RESEND_API_KEY.trim())
    : null;

  const notifier = new ResendNotifier(
    prisma,
    transport,
    workerEnv.EMAIL_FROM?.trim()
  );

  const processor = new AvailabilityProcessor(
    prisma,
    notifier,
    workerEnv.ALERT_EMAIL
  );

  const engine = new MonitoringEngine(
    prisma,
    workerEnv,
    adapters,
    rateLimiter,
    processor,
    notifier
  );

  const runOnceMode =
    process.argv.includes("--once") || process.env.WORKER_MODE === "once";

  const shutdown = async (signal: string) => {
    logWorkerInfo("worker_shutdown_signal", { signal });
    await engine.stop();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  if (runOnceMode) {
    await engine.runOnce();
    await prisma.$disconnect();
    return;
  }

  await engine.start();
}

main().catch((err) => {
  logWorkerError("worker_fatal_error", err);
  process.exit(1);
});
