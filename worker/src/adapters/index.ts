import type { MonitoringAdapter, Platform } from "@showwatch/shared";
import type { WorkerEnv } from "../config/env.js";
import type { PlatformRateLimiter } from "../rateLimit/platformLimiter.js";
import { BookMyShowAdapter } from "./bookmyshow.js";
import { PVRInoxAdapter } from "./pvrinox.js";
import { DistrictAdapter } from "./district.js";
import { TicketNewAdapter } from "./ticketnew.js";

export function createAdapterRegistry(
  env: WorkerEnv,
  rateLimiter?: PlatformRateLimiter
): Record<Platform, MonitoringAdapter> {
  return {
    BOOKMYSHOW: new BookMyShowAdapter({
      timeoutMs: env.HTTP_TIMEOUT_MS,
      userAgent: env.SCRAPER_USER_AGENT,
      authorizedFeedUrl: env.BOOKMYSHOW_FEED_URL,
    }),
    PVR_INOX: new PVRInoxAdapter({
      timeoutMs: env.HTTP_TIMEOUT_MS,
      userAgent: env.SCRAPER_USER_AGENT,
      authorizedFeedUrl: env.PVR_FEED_URL,
      enablePlaywright: env.ENABLE_PVR_PLAYWRIGHT,
    }),
    DISTRICT: new DistrictAdapter({
      timeoutMs: env.HTTP_TIMEOUT_MS,
      userAgent: env.SCRAPER_USER_AGENT,
      onBeforeNetworkFetch: rateLimiter
        ? () => rateLimiter.waitForSlot("DISTRICT")
        : undefined,
    }),
    TICKETNEW: new TicketNewAdapter({
      timeoutMs: env.HTTP_TIMEOUT_MS,
      userAgent: env.SCRAPER_USER_AGENT,
      onBeforeNetworkFetch: rateLimiter
        ? () => rateLimiter.waitForSlot("TICKETNEW")
        : undefined,
    }),
  };
}

export * from "./bookmyshow.js";
export * from "./pvrinox.js";
export * from "./district.js";
export * from "./ticketnew.js";
export * from "./utils.js";
