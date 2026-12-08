import {
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
  type AvailabilityResult,
  type MatchedShowtime,
  type MonitoringAdapter,
  type MonitoringTarget,
  type PlatformCapability,
} from "@showwatch/shared";
import {
  detectAntiBotOrCaptchaHtml,
  fetchWithTimeout,
  matchesFormat,
  matchesLanguage,
  matchesMovieTitle,
  matchesTargetDate,
  matchesTheatre,
} from "./utils.js";

export interface AuthorizedBookMyShowFeedItem {
  movieTitle: string;
  city: string;
  theatreName: string;
  theatreLocation?: string;
  showDate: string;
  showTime: string;
  language?: string;
  format?: string;
  availableSeats?: number;
  bookingUrl?: string;
}

export function parseBookMyShowFeedPayload(
  payload: { shows?: AuthorizedBookMyShowFeedItem[] },
  target: MonitoringTarget,
  responseTimeMs: number
): AvailabilityResult {
  const shows = payload.shows ?? [];
  const matched: MatchedShowtime[] = [];
  let bookingUrl = target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.BOOKMYSHOW;

  for (const s of shows) {
    if (!matchesMovieTitle(s.movieTitle, target.movieTitle)) continue;
    if (
      !matchesTheatre(
        s.theatreName,
        s.theatreLocation,
        target.theatreName,
        target.theatreLocation,
        target.city
      )
    ) {
      continue;
    }
    if (!matchesTargetDate(s.showDate, target)) continue;
    if (!matchesLanguage(s.language, target.language)) continue;
    if (!matchesFormat(s.format, target.format)) continue;
    if (typeof s.availableSeats === "number" && s.availableSeats <= 0) continue;

    if (s.bookingUrl) bookingUrl = s.bookingUrl;
    matched.push({
      showTime: s.showTime,
      language: s.language,
      format: s.format,
      availableSeats: s.availableSeats ?? null,
    });
  }

  return {
    platform: "BOOKMYSHOW",
    status: matched.length > 0 ? "OPEN" : "WAITING",
    supported: true,
    supportLevel: "SUPPORTED",
    bookingUrl,
    isDeepLink: Boolean(target.verifiedBookingUrl || matched.length > 0),
    matchedMovieTitle: matched.length > 0 ? target.movieTitle : undefined,
    matchedTheatreName: matched.length > 0 ? target.theatreName : undefined,
    matchedDate: matched.length > 0 ? target.targetDate : undefined,
    matchedShowtimes: matched,
    evidenceReference:
      matched.length > 0
        ? `bookmyshow_authorized_feed_open:${matched.length}`
        : "bookmyshow_authorized_feed_waiting",
    responseTimeMs,
  };
}

export function evaluateBookMyShowHttpResponse(
  httpStatus: number,
  body: string,
  target: MonitoringTarget,
  url: string,
  responseTimeMs: number
): AvailabilityResult {
  const antiBot = detectAntiBotOrCaptchaHtml(httpStatus, body);
  if (antiBot.blocked) {
    return {
      platform: "BOOKMYSHOW",
      status: "ERROR",
      supported: false,
      supportLevel: "UNSUPPORTED",
      bookingUrl: url,
      isDeepLink: false,
      matchedShowtimes: [],
      evidenceReference: "bookmyshow_cloudflare_or_antibot_blocked",
      errorMessage: `${antiBot.reason}. ShowWatch does not bypass Cloudflare protections.`,
      responseTimeMs,
      isTemporaryError: false,
      rateLimited: antiBot.rateLimited,
    };
  }

  return {
    platform: "BOOKMYSHOW",
    status: "UNKNOWN",
    supported: false,
    supportLevel: "UNSUPPORTED",
    bookingUrl: url,
    isDeepLink: false,
    matchedShowtimes: [],
    evidenceReference: "bookmyshow_unconfigured_or_unparseable",
    errorMessage:
      "BookMyShow direct HTML parsing is unsupported without an authorized API/feed.",
    responseTimeMs,
  };
}

export class BookMyShowAdapter implements MonitoringAdapter {
  public readonly platform = "BOOKMYSHOW" as const;

  constructor(
    private readonly options: {
      timeoutMs: number;
      userAgent: string;
      authorizedFeedUrl?: string;
    }
  ) {}

  getCapability(): PlatformCapability {
    const configured = Boolean(this.options.authorizedFeedUrl?.trim());
    return {
      platform: "BOOKMYSHOW",
      displayName: PLATFORM_DISPLAY_NAMES.BOOKMYSHOW,
      baseUrl: PLATFORM_BASE_URLS.BOOKMYSHOW,
      supportLevel: configured ? "SUPPORTED" : "UNSUPPORTED",
      method: configured
        ? "Authorized Feed Endpoint"
        : "Cloudflare Protected (No Public API)",
      summary: configured
        ? "Configured via authorized BOOKMYSHOW_FEED_URL."
        : "BookMyShow enforces Cloudflare HTTP 403 challenges on automated clients and provides no public API.",
      limitations: [
        "No official public developer API.",
        "Cloudflare blocks automated requests; ShowWatch never bypasses CAPTCHAs or bot protection.",
      ],
      configured,
      rateLimitPerMinute: 4,
    };
  }

  async checkAvailability(target: MonitoringTarget): Promise<AvailabilityResult> {
    const start = Date.now();
    const feedUrl = this.options.authorizedFeedUrl?.trim();

    if (!feedUrl) {
      return {
        platform: "BOOKMYSHOW",
        status: "ERROR",
        supported: false,
        supportLevel: "UNSUPPORTED",
        bookingUrl: target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.BOOKMYSHOW,
        isDeepLink: false,
        matchedShowtimes: [],
        evidenceReference: "bookmyshow_unsupported_no_public_api_cloudflare",
        errorMessage:
          "BookMyShow direct monitoring is UNSUPPORTED (no public API; Cloudflare blocks automated HTTP clients). Configure BOOKMYSHOW_FEED_URL if you hold authorized access.",
        responseTimeMs: Date.now() - start,
        isTemporaryError: false,
      };
    }

    try {
      const resp = await fetchWithTimeout(
        feedUrl,
        this.options.timeoutMs,
        this.options.userAgent
      );
      const responseTimeMs = Date.now() - start;

      if (resp.status >= 400) {
        return evaluateBookMyShowHttpResponse(
          resp.status,
          resp.body,
          target,
          feedUrl,
          responseTimeMs
        );
      }

      const payload = JSON.parse(resp.body) as {
        shows?: AuthorizedBookMyShowFeedItem[];
      };
      return parseBookMyShowFeedPayload(payload, target, responseTimeMs);
    } catch (err) {
      return {
        platform: "BOOKMYSHOW",
        status: "ERROR",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.BOOKMYSHOW,
        isDeepLink: false,
        matchedShowtimes: [],
        evidenceReference: "bookmyshow_feed_error",
        errorMessage: err instanceof Error ? err.message : String(err),
        responseTimeMs: Date.now() - start,
        isTemporaryError: true,
      };
    }
  }
}
