import { z } from "zod";
import "dotenv/config";

const workerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  WORKER_NAME: z.string().min(1).default("showwatch-worker-1"),
  DEFAULT_CHECK_INTERVAL_SECONDS: z.coerce.number().int().min(60).max(86400).default(120),
  WORKER_POLL_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
  WORKER_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  HTTP_TIMEOUT_MS: z.coerce.number().int().min(2000).max(60000).default(15000),
  LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  SCRAPER_USER_AGENT: z
    .string()
    .min(1)
    .default("ShowWatch/1.0 (Private Personal Tracker)"),
  ALERT_EMAIL: z.string().email().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  BOOKMYSHOW_FEED_URL: z.string().optional(),
  PVR_FEED_URL: z.string().optional(),
  ENABLE_PVR_PLAYWRIGHT: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function loadWorkerEnv(): WorkerEnv {
  const parsed = workerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid Worker environment variables:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid worker environment configuration");
  }
  return parsed.data;
}

export const workerEnv = loadWorkerEnv();
