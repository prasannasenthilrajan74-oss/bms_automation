import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { createApp } from "./app.js";
import { logError, logInfo } from "./utils/logger.js";

async function main() {
  const { app, authService } = createApp({ prisma, env });

  await authService.ensureBootstrapOwner();

  const server = app.listen(env.PORT, () => {
    logInfo("api_started", { port: env.PORT, env: env.NODE_ENV });
  });

  const shutdown = async (signal: string) => {
    logInfo("api_shutting_down", { signal });
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logError("api_fatal_startup_error", err);
  process.exit(1);
});
