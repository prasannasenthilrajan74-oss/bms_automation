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

export interface AuthorizedPVRFeedItem {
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

export function parsePVRFeedPayload(
  payload: { shows?: AuthorizedPVRFeedItem[] },
  target: MonitoringTarget,
  responseTimeMs: number
): AvailabilityResult {
  const shows = payload.shows ?? [];
  const matched: MatchedShowtime[] = [];
  let bookingUrl = target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.PVR_INOX;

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
    platform: "PVR_INOX",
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
        ? `pvrinox_authorized_feed_open:${matched.length}`
        : "pvrinox_authorized_feed_waiting",
    responseTimeMs,
  };
}

export class PVRInoxAdapter implements MonitoringAdapter {
  public readonly platform = "PVR_INOX" as const;

  constructor(
    private readonly options: {
      timeoutMs: number;
      userAgent: string;
      authorizedFeedUrl?: string;
      enablePlaywright?: boolean;
    }
  ) {}

  getCapability(): PlatformCapability {
    const configured =
      Boolean(this.options.authorizedFeedUrl?.trim()) ||
      Boolean(this.options.enablePlaywright);

    return {
      platform: "PVR_INOX",
      displayName: PLATFORM_DISPLAY_NAMES.PVR_INOX,
      baseUrl: PLATFORM_BASE_URLS.PVR_INOX,
      supportLevel: configured ? "SUPPORTED" : "NEEDS_CONFIGURATION",
      method: this.options.authorizedFeedUrl?.trim()
        ? "Authorized Feed Endpoint"
        : this.options.enablePlaywright
        ? "Opt-in Playwright Public SPA Inspection"
        : "Client-side SPA (No public SSR showtimes or official public API)",
      summary: configured
        ? "Configured via authorized PVR feed or opt-in Playwright inspection."
        : "PVR INOX uses a client-side SPA without a public developer API. Note: PVR and INOX theatres are generally available on District and TicketNew.",
      limitations: [
        "No official public API.",
        "Direct HTTP GET returns an empty SPA shell without showtime JSON.",
      ],
      configured,
      rateLimitPerMinute: 6,
    };
  }

  async checkAvailability(target: MonitoringTarget): Promise<AvailabilityResult> {
    const start = Date.now();
    const feedUrl = this.options.authorizedFeedUrl?.trim();

    if (feedUrl) {
      try {
        const resp = await fetchWithTimeout(
          feedUrl,
          this.options.timeoutMs,
          this.options.userAgent
        );
        const responseTimeMs = Date.now() - start;
        const antiBot = detectAntiBotOrCaptchaHtml(resp.status, resp.body);
        if (antiBot.blocked || resp.status >= 400) {
          return {
            platform: "PVR_INOX",
            status: "ERROR",
            supported: true,
            supportLevel: "SUPPORTED",
            bookingUrl: target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.PVR_INOX,
            isDeepLink: false,
            matchedShowtimes: [],
            evidenceReference: "pvrinox_feed_http_error",
            errorMessage: antiBot.reason ?? `HTTP ${resp.status}`,
            responseTimeMs,
            isTemporaryError: resp.status >= 500 || resp.status === 429,
            rateLimited: resp.status === 429,
          };
        }
        const payload = JSON.parse(resp.body) as {
          shows?: AuthorizedPVRFeedItem[];
        };
        return parsePVRFeedPayload(payload, target, responseTimeMs);
      } catch (err) {
        return {
          platform: "PVR_INOX",
          status: "ERROR",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.PVR_INOX,
          isDeepLink: false,
          matchedShowtimes: [],
          evidenceReference: "pvrinox_feed_network_error",
          errorMessage: err instanceof Error ? err.message : String(err),
          responseTimeMs: Date.now() - start,
          isTemporaryError: true,
        };
      }
    }

    return {
      platform: "PVR_INOX",
      status: "ERROR",
      supported: false,
      supportLevel: "NEEDS_CONFIGURATION",
      bookingUrl: target.verifiedBookingUrl ?? PLATFORM_BASE_URLS.PVR_INOX,
      isDeepLink: false,
      matchedShowtimes: [],
      evidenceReference: "pvrinox_needs_configuration_spa_no_public_api",
      errorMessage:
        "PVR INOX direct monitoring needs configuration (client-side SPA without public SSR/API). Use District or TicketNew for PVR/INOX cinemas, or configure PVR_FEED_URL.",
      responseTimeMs: Date.now() - start,
      isTemporaryError: false,
    };
  }
}
