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
  slugifyCity,
  slugifyMovieTitle,
} from "./utils.js";

interface TicketNewMovieMeta {
  id?: string;
  name?: string;
  label?: string;
  lang?: string;
  scrnFmt?: string;
  contentId?: number | string;
}

interface TicketNewCinemaMeta {
  id?: number | string;
  name?: string;
  address?: string;
  cityId?: number;
}

interface TicketNewArea {
  label?: string;
  sAvail?: number | null;
  seatsAvail?: number | null;
  sTotal?: number | null;
  seatsTotal?: number | null;
  price?: number | null;
  statusColor?: string | null;
}

interface TicketNewSession {
  sid?: string;
  cid?: number | string;
  mid?: string;
  showTime?: string;
  areas?: TicketNewArea[];
}

interface TicketNewSessionBucket {
  meta?: {
    movies?: TicketNewMovieMeta[];
    cinemas?: TicketNewCinemaMeta[];
    cinema?: TicketNewCinemaMeta;
    isPVRCinemaRemoved?: boolean;
  };
  pageData?: {
    sessions?: Record<string, TicketNewSession[]> | TicketNewSession[];
  };
}

export function discoverTicketNewMovieUrlFromCityHtml(
  cityHtml: string,
  movieTitle: string
): string | null {
  const links = [...cityHtml.matchAll(/href="(\/movies\/[^"?#]*-movie-detail-\d+)"/g)].map(
    (m) => m[1]
  );
  const uniqueLinks = Array.from(new Set(links));

  const targetSlug = slugifyMovieTitle(movieTitle);
  for (const link of uniqueLinks) {
    const slugPart =
      link.replace(/^\/movies\//, "").split("-movie-detail-")[0] ?? "";
    if (slugPart === targetSlug) {
      return `${PLATFORM_BASE_URLS.TICKETNEW}${link}`;
    }
  }

  for (const link of uniqueLinks) {
    const slugPart = (
      link.replace(/^\/movies\//, "").split("-movie-detail-")[0] ?? ""
    ).replace(/-/g, " ");
    if (matchesMovieTitle(slugPart, movieTitle)) {
      return `${PLATFORM_BASE_URLS.TICKETNEW}${link}`;
    }
  }

  return null;
}

function isAreaBookable(area: TicketNewArea): boolean {
  const avail = area.sAvail ?? area.seatsAvail;
  if (typeof avail === "number") {
    return avail > 0;
  }
  return Boolean(area.statusColor && area.statusColor !== "R");
}

export function parseTicketNewMovieHtml(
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
      platform: "TICKETNEW",
      status: "UNKNOWN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "ticketnew_missing_next_data",
      errorMessage: "TicketNew page did not contain __NEXT_DATA__ SSR payload",
      responseTimeMs,
      isTemporaryError: true,
    };
  }

  let parsed: {
    props?: {
      pageProps?: {
        initialState?: {
          movies?: {
            movieSessions?: Record<string, TicketNewSessionBucket>;
            cinemaSessions?: Record<string, TicketNewSessionBucket>;
          };
        };
      };
    };
  };

  try {
    parsed = JSON.parse(nextMatch[1]);
  } catch {
    return {
      platform: "TICKETNEW",
      status: "ERROR",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "ticketnew_invalid_next_data_json",
      errorMessage: "Failed to parse TicketNew __NEXT_DATA__ JSON",
      responseTimeMs,
      isTemporaryError: true,
    };
  }

  const moviesState = parsed?.props?.pageProps?.initialState?.movies;
  const movieSessions = moviesState?.movieSessions ?? {};
  const cinemaSessionsMap = moviesState?.cinemaSessions ?? {};
  const buckets = [
    ...Object.values(movieSessions),
    ...Object.values(cinemaSessionsMap),
  ];

  if (buckets.length === 0) {
    return {
      platform: "TICKETNEW",
      status: "WAITING",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedShowtimes: [],
      evidenceReference: "ticketnew_no_movie_sessions_yet",
      responseTimeMs,
    };
  }

  let matchedMovieName: string | undefined;
  let matchedTheatreName: string | undefined;
  let resolvedMovieId: string | undefined;
  let resolvedTheatreId: string | undefined;
  const matchedShowtimes: MatchedShowtime[] = [];

  for (const bucket of buckets) {
    const movies = bucket.meta?.movies ?? [];
    const matchingMovies = movies.filter((m) => {
      const titleOk = matchesMovieTitle(m.name ?? m.label ?? "", target.movieTitle);
      const langOk = matchesLanguage(m.lang, target.language);
      const fmtOk = matchesFormat(m.scrnFmt, target.format);
      return titleOk && langOk && fmtOk;
    });

    if (movies.length > 0 && matchingMovies.length === 0) {
      continue;
    }

    const movieById = new Map(matchingMovies.map((m) => [m.id ?? "", m]));
    if (matchingMovies[0]) {
      matchedMovieName = matchingMovies[0].name ?? matchingMovies[0].label;
      if (matchingMovies[0].contentId !== undefined) {
        resolvedMovieId = String(matchingMovies[0].contentId);
      }
    }

    const cinemas = bucket.meta?.cinema
      ? [bucket.meta.cinema]
      : bucket.meta?.cinemas ?? [];
    const matchingCinemas = cinemas.filter((c) =>
      matchesTheatre(
        c.name ?? "",
        c.address ?? "",
        target.theatreName,
        target.theatreLocation,
        target.city
      )
    );

    const rawSessions = bucket.pageData?.sessions;

    for (const cinema of matchingCinemas) {
      matchedTheatreName = cinema.name;
      if (cinema.id !== undefined) {
        resolvedTheatreId = String(cinema.id);
      }

      const cinemaSessions: TicketNewSession[] = Array.isArray(rawSessions)
        ? rawSessions
        : rawSessions?.[String(cinema.id ?? "")] ?? [];
      for (const session of cinemaSessions) {
        const metaMovie = session.mid ? movieById.get(session.mid) : undefined;
        if (matchingMovies.length > 0 && session.mid && !metaMovie) {
          continue;
        }
        if (!matchesTargetDate(session.showTime, target)) {
          continue;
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
          (sum, a) => sum + Math.max(0, a.sTotal ?? a.seatsTotal ?? 0),
          0
        );
        const prices = bookableAreas
          .map((a) => a.price)
          .filter((p): p is number => typeof p === "number" && p > 0);

        matchedShowtimes.push({
          showTime: session.showTime ?? target.targetDate,
          language: metaMovie?.lang ?? undefined,
          format: metaMovie?.scrnFmt ?? undefined,
          availableSeats: availSeats > 0 ? availSeats : null,
          totalSeats: totalSeats > 0 ? totalSeats : null,
          minPrice: prices.length > 0 ? Math.min(...prices) : null,
        });
      }
    }
  }

  if (matchedShowtimes.length > 0) {
    return {
      platform: "TICKETNEW",
      status: "OPEN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: pageUrl,
      isDeepLink: true,
      matchedMovieTitle: matchedMovieName ?? target.movieTitle,
      matchedTheatreName,
      matchedDate: target.targetDate,
      matchedShowtimes,
      evidenceReference: `ticketnew_open_shows:${matchedShowtimes.length}`,
      responseTimeMs,
      resolvedPlatformMovieId: resolvedMovieId,
      resolvedPlatformTheatreId: resolvedTheatreId,
    };
  }

  return {
    platform: "TICKETNEW",
    status: "WAITING",
    supported: true,
    supportLevel: "SUPPORTED",
    bookingUrl: pageUrl,
    isDeepLink: true,
    matchedMovieTitle: matchedMovieName,
    matchedTheatreName,
    matchedShowtimes: [],
    evidenceReference: matchedTheatreName
      ? "ticketnew_theatre_matched_no_bookable_shows_on_target_date"
      : "ticketnew_movie_checked_target_theatre_or_date_not_open",
    responseTimeMs,
    resolvedPlatformMovieId: resolvedMovieId,
    resolvedPlatformTheatreId: resolvedTheatreId,
  };
}

export class TicketNewAdapter implements MonitoringAdapter {
  public readonly platform = "TICKETNEW" as const;

  constructor(
    private readonly options: {
      timeoutMs: number;
      userAgent: string;
      onBeforeNetworkFetch?: () => Promise<void>;
    }
  ) {}

  getCapability(): PlatformCapability {
    return {
      platform: "TICKETNEW",
      displayName: PLATFORM_DISPLAY_NAMES.TICKETNEW,
      baseUrl: PLATFORM_BASE_URLS.TICKETNEW,
      supportLevel: "SUPPORTED",
      method: "Public SSR HTML (__NEXT_DATA__) Movie & Cinema Pages",
      summary:
        "Fetches public TicketNew city movie listings, movie detail, and cinema SSR payloads.",
      limitations: [
        "City slug must correspond to TicketNew's city path (e.g. chennai, bengaluru, mumbai).",
      ],
      configured: true,
      rateLimitPerMinute: 20,
    };
  }

  private async resolveMoviePageUrl(target: MonitoringTarget): Promise<string | null> {
    if (target.verifiedBookingUrl) {
      const check = validatePlatformUrl(target.verifiedBookingUrl, "TICKETNEW");
      if (!check.valid) {
        throw new Error(`Invalid TicketNew URL: ${check.reason}`);
      }
      return check.normalizedUrl;
    }

    if (target.platformMovieId) {
      const movieSlug = slugifyMovieTitle(target.movieTitle);
      return `${PLATFORM_BASE_URLS.TICKETNEW}/movies/${movieSlug}-movie-detail-${target.platformMovieId}`;
    }

    const citySlug = slugifyCity(target.city);
    const cityUrl = `${PLATFORM_BASE_URLS.TICKETNEW}/movies/${citySlug}`;
    const cityResp = await cachedFetchWithRateLimit(
      cityUrl,
      this.options.timeoutMs,
      this.options.userAgent,
      this.options.onBeforeNetworkFetch
    );
    if (cityResp.status >= 400) {
      throw new Error(`TicketNew city page returned HTTP ${cityResp.status}`);
    }
    const antiBot = detectAntiBotOrCaptchaHtml(cityResp.status, cityResp.body);
    if (antiBot.blocked) {
      throw new Error(antiBot.reason ?? "TicketNew city listing blocked");
    }

    return discoverTicketNewMovieUrlFromCityHtml(cityResp.body, target.movieTitle);
  }

  async checkAvailability(target: MonitoringTarget): Promise<AvailabilityResult> {
    const start = Date.now();
    const citySlug = slugifyCity(target.city);
    const cityFallbackUrl = `${PLATFORM_BASE_URLS.TICKETNEW}/movies/${citySlug}`;

    try {
      const pageUrl = await this.resolveMoviePageUrl(target);
      if (!pageUrl && !target.platformTheatreId) {
        return {
          platform: "TICKETNEW",
          status: "WAITING",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: cityFallbackUrl,
          isDeepLink: false,
          matchedShowtimes: [],
          evidenceReference: "ticketnew_movie_not_listed_in_city_yet",
          responseTimeMs: Date.now() - start,
        };
      }

      if (pageUrl) {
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
            platform: "TICKETNEW",
            status: "ERROR",
            supported: true,
            supportLevel: "SUPPORTED",
            bookingUrl: pageUrl,
            isDeepLink: true,
            matchedShowtimes: [],
            evidenceReference: "ticketnew_access_restricted",
            errorMessage: antiBot.reason,
            responseTimeMs,
            isTemporaryError: true,
            rateLimited: antiBot.rateLimited,
          };
        }

        if (resp.status >= 400) {
          return {
            platform: "TICKETNEW",
            status: "ERROR",
            supported: true,
            supportLevel: "SUPPORTED",
            bookingUrl: pageUrl,
            isDeepLink: true,
            matchedShowtimes: [],
            evidenceReference: `ticketnew_http_${resp.status}`,
            errorMessage: `TicketNew returned HTTP ${resp.status}`,
            responseTimeMs,
            isTemporaryError: resp.status >= 500 || resp.status === 429,
            rateLimited: resp.status === 429,
          };
        }

        const primaryRes = parseTicketNewMovieHtml(
          resp.body,
          target,
          pageUrl,
          responseTimeMs
        );
        if (
          primaryRes.status === "OPEN" ||
          primaryRes.matchedTheatreName ||
          !target.platformTheatreId ||
          target.verifiedBookingUrl
        ) {
          return primaryRes;
        }
      }

      // Per-cinema fallback when movie detail SSR defaulted to another city and platformTheatreId is known
      const cinemaUrl = `${PLATFORM_BASE_URLS.TICKETNEW}/movies/${citySlug}/cinema-c/${target.platformTheatreId}`;
      const cinemaResp = await cachedFetchWithRateLimit(
        cinemaUrl,
        this.options.timeoutMs,
        this.options.userAgent,
        this.options.onBeforeNetworkFetch
      );
      const responseTimeMs = Date.now() - start;
      const cinemaAntiBot = detectAntiBotOrCaptchaHtml(
        cinemaResp.status,
        cinemaResp.body
      );
      if (cinemaAntiBot.blocked || cinemaResp.status >= 400) {
        return {
          platform: "TICKETNEW",
          status: "ERROR",
          supported: true,
          supportLevel: "SUPPORTED",
          bookingUrl: cinemaUrl,
          isDeepLink: true,
          matchedShowtimes: [],
          evidenceReference: `ticketnew_cinema_http_${cinemaResp.status}`,
          errorMessage: cinemaAntiBot.reason ?? `HTTP ${cinemaResp.status}`,
          responseTimeMs,
          isTemporaryError: true,
          rateLimited: cinemaAntiBot.rateLimited || cinemaResp.status === 429,
        };
      }

      return parseTicketNewMovieHtml(
        cinemaResp.body,
        target,
        cinemaUrl,
        responseTimeMs
      );
    } catch (err) {
      return {
        platform: "TICKETNEW",
        status: "ERROR",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: target.verifiedBookingUrl ?? cityFallbackUrl,
        isDeepLink: Boolean(target.verifiedBookingUrl),
        matchedShowtimes: [],
        evidenceReference: "ticketnew_network_or_timeout_error",
        errorMessage: err instanceof Error ? err.message : String(err),
        responseTimeMs: Date.now() - start,
        isTemporaryError: true,
      };
    }
  }
}
