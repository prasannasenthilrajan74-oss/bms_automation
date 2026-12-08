import type { Platform } from "@showwatch/shared";

export class PlatformRateLimiter {
  private readonly lastRequestAt = new Map<Platform, number>();

  constructor(private readonly ratesPerMinute: Record<Platform, number>) {}

  async waitForSlot(platform: Platform): Promise<void> {
    const rpm = Math.max(1, this.ratesPerMinute[platform] ?? 6);
    const minIntervalMs = Math.ceil(60_000 / rpm);
    const now = Date.now();
    const prev = this.lastRequestAt.get(platform) ?? 0;
    const elapsed = now - prev;

    if (elapsed < minIntervalMs) {
      const waitMs = minIntervalMs - elapsed;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    this.lastRequestAt.set(platform, Date.now());
  }
}

export function computeBackoffSeconds(
  consecutiveFailures: number,
  rateLimited: boolean
): number {
  const base = rateLimited ? 180 : 60;
  return Math.min(base * Math.pow(2, Math.max(0, consecutiveFailures - 1)), 3600);
}
