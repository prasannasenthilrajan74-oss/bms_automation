import {
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
  validatePlatformUrl,
  type Platform,
  type PlatformCapability,
} from "@showwatch/shared";
import type { ApiEnv } from "../config/env.js";

export function getPlatformCapabilities(env: ApiEnv): PlatformCapability[] {
  const bmsFeedConfigured = Boolean(env.BOOKMYSHOW_FEED_URL?.trim());
  const pvrConfigured =
    Boolean(env.PVR_FEED_URL?.trim()) || env.ENABLE_PVR_PLAYWRIGHT;

  return [
    {
      platform: "DISTRICT",
      displayName: PLATFORM_DISPLAY_NAMES.DISTRICT,
      baseUrl: PLATFORM_BASE_URLS.DISTRICT,
      supportLevel: "SUPPORTED",
      method: "Permitted Public SSR HTML (__NEXT_DATA__) + Official XML Sitemaps",
      summary:
        "Actively supported. District by Zomato allows public /movies/ indexing in robots.txt, provides official movie/cinema XML sitemaps on cdn.district.in, and embeds structured showtimes and seat availability in Next.js SSR HTML.",
      limitations: [
        "District robots.txt disallows query-string URLs (/*?), so only clean path URLs are polled.",
        "Automatic sitemap discovery works best when a movie has an active District detail URL; manual District movie URLs are also supported.",
      ],
      configured: true,
      rateLimitPerMinute: 12,
    },
    {
      platform: "TICKETNEW",
      displayName: PLATFORM_DISPLAY_NAMES.TICKETNEW,
      baseUrl: PLATFORM_BASE_URLS.TICKETNEW,
      supportLevel: "SUPPORTED",
      method: "Public SSR HTML (__NEXT_DATA__) Movie & Cinema Pages",
      summary:
        "Actively supported. TicketNew serves Next.js SSR pages for city movie listings, movie detail pages, and cinema showtime pages containing real showtimes, languages, formats, and seat availability.",
      limitations: [
        "City slug must match TicketNew's city path (e.g. bengaluru, mumbai, chennai, hyderabad, delhi-ncr).",
        "Movie discovery uses the city listing page or a verified manual TicketNew movie/cinema URL.",
      ],
      configured: true,
      rateLimitPerMinute: 12,
    },
    {
      platform: "PVR_INOX",
      displayName: PLATFORM_DISPLAY_NAMES.PVR_INOX,
      baseUrl: PLATFORM_BASE_URLS.PVR_INOX,
      supportLevel: pvrConfigured ? "SUPPORTED" : "NEEDS_CONFIGURATION",
      method: pvrConfigured
        ? env.PVR_FEED_URL
          ? "Configured Authorized Feed Endpoint"
          : "Opt-in Playwright Public SPA Inspection"
        : "Client-side SPA (No public SSR showtimes or official public API)",
      summary: pvrConfigured
        ? "Configured via optional feed or opt-in Playwright inspection."
        : "PVR INOX serves a client-side SPA with no official public developer API. Direct unauthenticated HTTP polling cannot reliably read showtimes without violating access controls or enabling browser rendering. Tip: PVR and INOX theatres are usually bookable via District and TicketNew.",
      limitations: [
        "No official public API from PVR INOX.",
        "Direct HTTP fetch returns a minimal SPA shell without showtime JSON.",
        "Configure PVR_FEED_URL (authorized endpoint) or explicitly opt into ENABLE_PVR_PLAYWRIGHT=true if permitted.",
      ],
      configured: pvrConfigured,
      rateLimitPerMinute: 6,
    },
    {
      platform: "BOOKMYSHOW",
      displayName: PLATFORM_DISPLAY_NAMES.BOOKMYSHOW,
      baseUrl: PLATFORM_BASE_URLS.BOOKMYSHOW,
      supportLevel: bmsFeedConfigured ? "SUPPORTED" : "UNSUPPORTED",
      method: bmsFeedConfigured
        ? "Configured Authorized Feed Endpoint"
        : "Cloudflare Bot Management (Blocked for automated HTTP clients)",
      summary: bmsFeedConfigured
        ? "Configured via authorized BOOKMYSHOW_FEED_URL."
        : "BookMyShow does not provide a public API and enforces Cloudflare bot challenges (HTTP 403) on automated HTTP requests. ShowWatch never bypasses Cloudflare or CAPTCHAs, so direct BookMyShow polling is marked UNSUPPORTED unless an authorized feed is configured.",
      limitations: [
        "No public developer API.",
        "Cloudflare returns HTTP 403 challenge pages to automated clients; ShowWatch will never attempt to bypass anti-bot controls.",
        "If BookMyShow is selected on a tracker without an authorized feed, the adapter records UNSUPPORTED/ERROR without false positives while other platforms continue normally.",
      ],
      configured: bmsFeedConfigured,
      rateLimitPerMinute: 4,
    },
  ];
}

export async function inspectManualPlatformUrl(
  rawUrl: string,
  platform: Platform
): Promise<{
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
  detectedTitle?: string;
  detectedCinemas?: Array<{ name: string; city?: string }>;
  detectedDates?: string[];
}> {
  const check = validatePlatformUrl(rawUrl, platform);
  if (!check.valid) {
    return { valid: false, reason: check.reason };
  }

  // Only inspect permitted SSR platforms (District and TicketNew) directly
  if (platform !== "DISTRICT" && platform !== "TICKETNEW") {
    return {
      valid: true,
      normalizedUrl: check.normalizedUrl,
      reason:
        "URL passed domain and SSRF validation. Live pre-inspection is unavailable because this platform restricts direct automated scraping.",
    };
  }

  // Respect District robots.txt rule: Disallow: /*?
  const parsed = new URL(check.normalizedUrl);
  if (platform === "DISTRICT" && parsed.search.length > 0) {
    return {
      valid: false,
      reason:
        "District robots.txt disallows URLs with query parameters (/*?). Please provide the clean canonical path URL without '?' parameters.",
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(check.normalizedUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": process.env.SCRAPER_USER_AGENT || "ShowWatch/1.0",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "manual",
    });
    clearTimeout(timer);

    if (resp.status >= 300 && resp.status < 400) {
      return {
        valid: true,
        normalizedUrl: check.normalizedUrl,
        reason: `URL responded with redirect (${resp.status}); saved as manual URL.`,
      };
    }

    if (!resp.ok) {
      return {
        valid: true,
        normalizedUrl: check.normalizedUrl,
        reason: `URL validated against allowlist, though live preview returned HTTP ${resp.status}.`,
      };
    }

    const html = await resp.text();
    const match = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
    );
    if (!match) {
      return {
        valid: true,
        normalizedUrl: check.normalizedUrl,
        reason: "URL validated; page did not contain __NEXT_DATA__ SSR payload.",
      };
    }

    const data = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          initialState?: {
            movies?: {
              movieSessions?: Record<string, Record<string, unknown>>;
            };
          };
        };
      };
    };
    const movieSessions =
      data?.props?.pageProps?.initialState?.movies?.movieSessions ?? {};
    const firstKey = Object.keys(movieSessions)[0];
    if (!firstKey) {
      return {
        valid: true,
        normalizedUrl: check.normalizedUrl,
        reason: "URL validated; no active sessions are currently open on that page yet.",
      };
    }

    const sessionBucket = movieSessions[firstKey] as {
      meta?: {
        movie?: { name?: string };
        movies?: Array<{ name?: string }>;
        cinemas?: Array<{ name?: string }>;
        showDates?: string[];
      };
      data?: { sessionDates?: string[] };
      arrangedSessions?: Array<{ data?: { name?: string; city?: string } }>;
    };

    const detectedTitle =
      sessionBucket?.meta?.movie?.name ||
      sessionBucket?.meta?.movies?.[0]?.name;
    const detectedDates =
      sessionBucket?.data?.sessionDates || sessionBucket?.meta?.showDates || [];
    const arranged = sessionBucket?.arrangedSessions || [];
    const metaCinemas = sessionBucket?.meta?.cinemas || [];
    const detectedCinemas = [
      ...arranged.map((a) => ({
        name: a.data?.name || "",
        city: a.data?.city,
      })),
      ...metaCinemas.map((c) => ({ name: c.name || "" })),
    ]
      .filter((c) => c.name.length > 0)
      .slice(0, 25);

    return {
      valid: true,
      normalizedUrl: check.normalizedUrl,
      detectedTitle,
      detectedDates,
      detectedCinemas,
    };
  } catch (err) {
    return {
      valid: true,
      normalizedUrl: check.normalizedUrl,
      reason: `URL passed security validation; live preview skipped (${
        err instanceof Error ? err.message : "network error"
      }).`,
    };
  }
}
