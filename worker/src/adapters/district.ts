import {
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
  validatePlatformUrl,
  type AvailabilityResult,
  type MatchedShowtime,
  type MonitoringAdapter,
  type MonitoringTarget,
  type PlatformCapability,
} from "@showwatch/shared";
import {
  cachedFetchWithRateLimit,
  detectAntiBotOrCaptchaHtml,
  matchesFormat,
  matchesLanguage,
  matchesMovieTitle,
  matchesTargetDate,
  matchesTheatre,
  normalizeText,
  slugifyCity,
  slugifyMovieTitle,
} from "./utils.js";

interface DistrictArea {
  code?: string;
  label?: string;
  sAvail?: number | null;
  seatsAvail?: number | null;
  sTotal?: number | null;
  price?: number | null;
  statusColor?: string | null;
}

interface DistrictSession {
  sid?: string;
  cid?: number | string;
  mid?: string;
  showTime?: string;
  showTimeLocal?: string;
  showDate?: string;
  lang?: string;
  language?: string;
  scrnFmt?: string;
  format?: string;
  areas?: DistrictArea[];
}

interface DistrictArrangedCinema {
  data?: {
    id?: number | string;
    name?: string;
    address?: string;
    city?: string;
  };
  entityUrl?: string;
  sessions?: DistrictSession[];
}

interface DistrictMovieBucket {
  meta?: {
    movie?: {
      content_id?: number | string;
      name?: string;
      primary_language?: string;
      upcoming_movie_text?: string;
      format?: string;
    };
    showDates?: string[];
    movieLanguage?: string;
  };
  data?: {
    sessionDates?: string[];
  };
  arrangedSessions?: DistrictArrangedCinema[];
}

const DISTRICT_SITEMAP_URL = "https://cdn.district.in/sitemap/sitemap-movie-detail-pages.xml";
const SITEMAP_CACHE_TTL_MS = 15 * 60 * 1000;

let cachedSitemapLocs: { fetchedAt: number; urls: string[] } | null = null;

export function extractDistrictSitemapMatches(
  sitemapXml: string,
  movieTitle: string,
  city: string
): string | null {
  const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  return findBestDistrictUrlInList(locs, movieTitle, city);
}

export function findBestDistrictUrlInList(
  urls: string[],
  movieTitle: string,
  city: string
): string | null {
  const movieSlug = slugifyMovieTitle(movieTitle);
  const citySlug = slugifyCity(city);
  const cityNeedle = `-movie-tickets-in-${citySlug}-`;

  const cityMatches = urls.filter((u) => u.toLowerCase().includes(cityNeedle));
  for (const url of cityMatches) {
    const pathname = url.split("/movies/")[1] ?? "";
    const slugPart = pathname.split("-movie-tickets-in-")[0] ?? "";
    if (slugPart === movieSlug) {
      return url;
    }
  }

  // Fallback token-based match on movie slug
  const targetTokens = normalizeText(movieTitle).split(" ").filter(Boolean);
  for (const url of cityMatches) {
    const pathname = url.split("/movies/")[1] ?? "";
    const slugPart = (pathname.split("-movie-tickets-in-")[0] ?? "").replace(/-/g, " ");
    if (matchesMovieTitle(slugPart, movieTitle) && targetTokens.length > 0) {
      return url;
    }
  }

  return null;
}

function isAreaBookable(area: DistrictArea): boolean {
  const avail = area.sAvail ?? area.seatsAvail;
  if (typeof avail === "number") {
    return avail > 0;
  }
  return Boolean(area.statusColor && area.statusColor !== "R");
}

export function parseDistrictHtml(
  html: string,
  target: MonitoringTarget,
  pageUrl: string,
  responseTimeMs: number
): AvailabilityResult {
  const nextMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextMatch) {
    return {
      platform: "DISTRICT",
      status: "UNKNOWN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "missing_next_data_payload",
      errorMessage: "District page did not contain expected __NEXT_DATA__ SSR payload",
      responseTimeMs,
      isTemporaryError: true,
    };
  }

  let parsed: {
    props?: {
      pageProps?: {
        initialState?: {
          movies?: {
            movieSessions?: Record<string, DistrictMovieBucket>;
          };
        };
      };
    };
  };

  try {
    parsed = JSON.parse(nextMatch[1]);
  } catch {
    return {
      platform: "DISTRICT",
      status: "ERROR",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "invalid_next_data_json",
      errorMessage: "Failed to parse District __NEXT_DATA__ JSON",
      responseTimeMs,
      isTemporaryError: true,
    };
  }

  const movieSessions =
    parsed?.props?.pageProps?.initialState?.movies?.movieSessions ?? {};
  const buckets = Object.values(movieSessions);

  if (buckets.length === 0) {
    return {
      platform: "DISTRICT",
      status: "WAITING",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "district_no_active_movie_sessions_yet",
      responseTimeMs,
    };
  }

  let matchedMovieName: string | undefined;
  let matchedTheatreName: string | undefined;
  let resolvedMovieId: string | undefined;
  let resolvedTheatreId: string | undefined;
  const matchedShowtimes: MatchedShowtime[] = [];

  for (const bucket of buckets) {
    const movieMeta = bucket.meta?.movie;
    const candidateMovieName = movieMeta?.name ?? "";
    if (candidateMovieName && !matchesMovieTitle(candidateMovieName, target.movieTitle)) {
      continue;
    }

    matchedMovieName = candidateMovieName || target.movieTitle;
    if (movieMeta?.content_id) {
      resolvedMovieId = `MV${movieMeta.content_id}`;
    }

    const defaultLang = movieMeta?.primary_language || bucket.meta?.movieLanguage;
    const defaultFmt = movieMeta?.format;

    const arranged = bucket.arrangedSessions ?? [];
    for (const cinemaEntry of arranged) {
      const cName = cinemaEntry.data?.name ?? "";
      const cAddr = cinemaEntry.data?.address ?? "";
      if (
        !matchesTheatre(
          cName,
          cAddr,
          target.theatreName,
          target.theatreLocation,
          target.city
        )
      ) {
        continue;
      }

      matchedTheatreName = cName;
      if (cinemaEntry.data?.id !== undefined) {
        resolvedTheatreId = String(cinemaEntry.data.id);
      }

      for (const session of cinemaEntry.sessions ?? []) {
        const showDateCandidate =
          session.showDate ?? session.showTimeLocal ?? session.showTime;
        if (!matchesTargetDate(showDateCandidate, target)) {
          continue;
        }

        const sessLang = session.lang ?? session.language ?? defaultLang;
        if (target.language && sessLang && !matchesLanguage(sessLang, target.language)) {
          continue;
        }
        if (target.language && !sessLang) {
          continue;
        }

        const sessFmt = session.scrnFmt ?? session.format ?? defaultFmt;
        if (target.format) {
          if (!sessFmt || !matchesFormat(sessFmt, target.format)) {
            continue;
          }
        }

        const areas = session.areas ?? [];
        const bookableAreas = areas.filter(isAreaBookable);
        if (bookableAreas.length === 0) {
          continue;
        }

        const availSeats = bookableAreas.reduce(
          (sum, a) => sum + Math.max(0, a.sAvail ?? a.seatsAvail ?? 0),
          0
        );
        const totalSeats = areas.reduce(
          (sum, a) => sum + Math.max(0, a.sTotal ?? 0),
          0
        );
        const prices = bookableAreas
          .map((a) => a.price)
          .filter((p): p is number => typeof p === "number" && p > 0);

        matchedShowtimes.push({
          showTime: session.showTimeLocal ?? session.showTime ?? target.targetDate,
          language: sessLang ?? undefined,
          format: sessFmt ?? undefined,
          availableSeats: availSeats > 0 ? availSeats : null,
          totalSeats: totalSeats > 0 ? totalSeats : null,
          minPrice: prices.length > 0 ? Math.min(...prices) : null,
        });
      }
    }
  }

  if (matchedShowtimes.length > 0) {
    return {
      platform: "DISTRICT",
      status: "OPEN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedMovieTitle: matchedMovieName,
      matchedTheatreName,
      matchedDate: target.targetDate,
      matchedShowtimes,
      evidenceReference: `district_open_shows:${matchedShowtimes.length}`,
      responseTimeMs,
      resolvedPlatformMovieId: resolvedMovieId,
      resolvedPlatformTheatreId: resolvedTheatreId,
    };
  }

  return {
    platform: "DISTRICT",
    status: "WAITING",
    supported: true,
    supportLevel: "SUPPORTED",
    bookingUrl: pageUrl,
    isDeepLink: true,
    matchedMovieTitle: matchedMovieName,
    matchedTheatreName,
    matchedShowtimes: [],
    evidenceReference: matchedTheatreName
      ? "district_theatre_matched_no_bookable_shows_on_target_date"
      : "district_movie_checked_target_theatre_or_date_not_open",
    responseTimeMs,
    resolvedPlatformMovieId: resolvedMovieId,
    resolvedPlatformTheatreId: resolvedTheatreId,
  };
}

export class DistrictAdapter implements MonitoringAdapter {
  public readonly platform = "DISTRICT" as const;

  constructor(
    private readonly options: {
      timeoutMs: number;
      userAgent: string;
      onBeforeNetworkFetch?: () => Promise<void>;
    }
  ) {}

  getCapability(): PlatformCapability {
    return {
      platform: "DISTRICT",
      displayName: PLATFORM_DISPLAY_NAMES.DISTRICT,
      baseUrl: PLATFORM_BASE_URLS.DISTRICT,
      supportLevel: "SUPPORTED",
      method: "Permitted Public SSR HTML (__NEXT_DATA__) + Official XML Sitemaps",
      summary: "Public movie listings and showtimes via SSR HTML and XML sitemaps.",
      limitations: [
        "District robots.txt disallows query-string URLs (/*?), so only canonical path URLs are requested.",
      ],
      configured: true,
      rateLimitPerMinute: 12,
    };
  }

  private async resolveMoviePageUrl(target: MonitoringTarget): Promise<string | null> {
    if (target.verifiedBookingUrl) {
      const check = validatePlatformUrl(target.verifiedBookingUrl, "DISTRICT");
      if (!check.valid) {
        throw new Error(`Invalid District URL: ${check.reason}`);
      }
      const parsed = new URL(check.normalizedUrl);
      if (parsed.search.length > 0) {
        throw new Error("District robots.txt disallows query parameters (/*?)");
      }
      return check.normalizedUrl;
    }

    if (target.platformMovieId) {
      const movieSlug = slugifyMovieTitle(target.movieTitle);
      const citySlug = slugifyCity(target.city);
      return `https://www.district.in/movies/${movieSlug}-movie-tickets-in-${citySlug}-${target.platformMovieId}`;
    }

    const now = Date.now();
    if (!cachedSitemapLocs || now - cachedSitemapLocs.fetchedAt > SITEMAP_CACHE_TTL_MS) {
      const sitemapRes = await cachedFetchWithRateLimit(
        DISTRICT_SITEMAP_URL,
        this.options.timeoutMs,
        this.options.userAgent,
        this.options.onBeforeNetworkFetch,
        SITEMAP_CACHE_TTL_MS
      );
      if (sitemapRes.status !== 200) {
        throw new Error(`District sitemap fetch failed with HTTP ${sitemapRes.status}`);
      }
      const urls = [...sitemapRes.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
        (m) => m[1]
      );
      cachedSitemapLocs = { fetchedAt: now, urls };
    }

    return findBestDistrictUrlInList(
      cachedSitemapLocs.urls,
      target.movieTitle,
      target.city
    );
  }

  async checkAvailability(target: MonitoringTarget): Promise<AvailabilityResult> {
    const start = Date.now();
    try {
      const pageUrl = await this.resolveMoviePageUrl(target);
      if (!pageUrl) {
        return {
          platform: "DISTRICT",
          status: "WAITING",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: `${PLATFORM_BASE_URLS.DISTRICT}/movies/`,
          isDeepLink: false,
          matchedShowtimes: [],
          evidenceReference: "district_movie_not_in_sitemap_for_city_yet",
          responseTimeMs: Date.now() - start,
        };
      }

      const resp = await cachedFetchWithRateLimit(
        pageUrl,
        this.options.timeoutMs,
        this.options.userAgent,
        this.options.onBeforeNetworkFetch
      );
      const responseTimeMs = Date.now() - start;

      const antiBot = detectAntiBotOrCaptchaHtml(resp.status, resp.body);
      if (antiBot.blocked) {
        return {
          platform: "DISTRICT",
          status: "ERROR",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: pageUrl,
          isDeepLink: true,
          matchedShowtimes: [],
          evidenceReference: "district_access_restricted",
          errorMessage: antiBot.reason,
          responseTimeMs,
          isTemporaryError: true,
          rateLimited: antiBot.rateLimited,
        };
      }

      if (resp.status >= 400) {
        return {
          platform: "DISTRICT",
          status: "ERROR",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: pageUrl,
          isDeepLink: true,
          matchedShowtimes: [],
          evidenceReference: `district_http_${resp.status}`,
          errorMessage: `District returned HTTP ${resp.status}`,
          responseTimeMs,
          isTemporaryError: resp.status >= 500 || resp.status === 429,
          rateLimited: resp.status === 429,
        };
      }

      return parseDistrictHtml(resp.body, target, pageUrl, responseTimeMs);
    } catch (err) {
      return {
        platform: "DISTRICT",
        status: "ERROR",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: target.verifiedBookingUrl ?? `${PLATFORM_BASE_URLS.DISTRICT}/movies/`,
        isDeepLink: Boolean(target.verifiedBookingUrl),
        matchedShowtimes: [],
        evidenceReference: "district_network_or_timeout_error",
        errorMessage: err instanceof Error ? err.message : String(err),
        responseTimeMs: Date.now() - start,
        isTemporaryError: true,
      };
    }
  }
}
