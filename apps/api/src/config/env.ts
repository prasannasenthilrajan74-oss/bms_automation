import { z } from "zod";
import "dotenv/config";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default("dev-only-session-secret-change-me-in-production"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  COOKIE_NAME: z.string().min(1).default("showwatch_session"),
  COOKIE_CROSS_SITE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  OWNER_EMAIL: z.string().email().optional(),
  OWNER_PASSWORD: z.string().min(8).optional(),
  ALERT_EMAIL: z.string().email().optional(),
  DEFAULT_CHECK_INTERVAL_SECONDS: z.coerce.number().int().min(60).max(86400).default(120),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  BOOKMYSHOW_FEED_URL: z.string().optional(),
  PVR_FEED_URL: z.string().optional(),
  ENABLE_PVR_PLAYWRIGHT: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type ApiEnv = z.infer<typeof envSchema>;

export function loadApiEnv(): ApiEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid API environment variables:", parsed.error.flatten().fieldErrors);
    throw new Error("Invalid environment configuration");
  }
  if (
    parsed.data.NODE_ENV === "production" &&
    parsed.data.SESSION_SECRET.includes("dev-only")
  ) {
    throw new Error("SESSION_SECRET must be explicitly set in production");
  }
  return parsed.data;
}

export const env = loadApiEnv();
