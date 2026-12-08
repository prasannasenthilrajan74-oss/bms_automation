import { describe, expect, it, vi, afterEach } from "vitest";
import { CHENNAI_THEATRES, type MonitoringTarget } from "@showwatch/shared";
import {
  BookMyShowAdapter,
  DistrictAdapter,
  PVRInoxAdapter,
  TicketNewAdapter,
  clearHttpFetchCache,
  evaluateBookMyShowHttpResponse,
  matchesTheatre,
  parseDistrictHtml,
  parseTicketNewMovieHtml,
} from "../worker/src/adapters/index.js";
import { AvailabilityProcessor } from "../worker/src/detector/availabilityProcessor.js";
import { ResendNotifier } from "../worker/src/notifications/resendNotifier.js";
import { MonitoringEngine } from "../worker/src/scheduler/monitoringEngine.js";
import { PlatformRateLimiter } from "../worker/src/rateLimit/platformLimiter.js";
import { createMockPrisma } from "./helpers/mockPrisma.js";

function makeTarget(overrides: Partial<MonitoringTarget> = {}): MonitoringTarget {
  return {
    trackerId: "trk_1",
    theatreId: "th_1",
    movieTitle: "Avengers: Doomsday",
    city: "Bengaluru",
    language: "English",
    format: "IMAX 3D",
    targetDate: "2026-12-17",
    theatreName: "PVR Orion Mall",
    theatreLocation: "Rajajinagar",
    ...overrides,
  };
}

function buildDistrictHtml(options: {
  movieName?: string;
  language?: string;
  format?: string;
  cinemaName?: string;
  cinemaAddress?: string;
  showDate?: string;
  sAvail?: number;
  statusColor?: string;
}): string {
  const payload = {
    props: {
      pageProps: {
        initialState: {
          movies: {
            movieSessions: {
              mm5dpqtqjz: {
                meta: {
                  movie: {
                    content_id: 176735,
                    name: options.movieName ?? "Avengers: Doomsday",
                    primary_language: options.language ?? "English",
                    format: options.format ?? "IMAX 3D",
                  },
                },
                data: { sessionDates: [options.showDate ?? "2026-12-17"] },
                arrangedSessions: [
                  {
                    data: {
                      id: 925,
                      name: options.cinemaName ?? "PVR INOX Orion Mall, Rajajinagar, Bengaluru",
                      address: options.cinemaAddress ?? "Brigade Gateway, Rajajinagar, Bengaluru",
                      city: "Bengaluru",
                    },
                    sessions: [
                      {
                        sid: "8226",
                        showDate: options.showDate ?? "2026-12-17",
                        showTimeLocal: `${options.showDate ?? "2026-12-17"}T19:30:00`,
                        lang: options.language ?? "English",
                        scrnFmt: options.format ?? "IMAX 3D",
                        areas: [
                          {
                            label: "EXECUTIVE",
                            sAvail: options.sAvail ?? 42,
                            sTotal: 164,
                            price: 650,
                            statusColor: options.statusColor ?? "G",
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    },
  };
  return `<html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    payload
  )}</script></head><body></body></html>`;
}

function buildTicketNewHtml(options: {
  movieName?: string;
  language?: string;
  format?: string;
  cinemaName?: string;
  cinemaAddress?: string;
  showTime?: string;
  sAvail?: number;
}): string {
  const payload = {
    props: {
      pageProps: {
        initialState: {
          movies: {
            movieSessions: {
              zdwddffdqq: {
                meta: {
                  movies: [
                    {
                      id: "OBEP2T",
                      name: options.movieName ?? "Avengers: Doomsday",
                      lang: options.language ?? "English",
                      scrnFmt: options.format ?? "IMAX 3D",
                      contentId: 176735,
                    },
                  ],
                  cinemas: [
                    {
                      id: 1410,
                      name: options.cinemaName ?? "PVR Orion Mall, Rajajinagar",
                      address:
                        options.cinemaAddress ??
                        "Dr Rajkumar Road, Rajajinagar, Bengaluru",
                    },
                  ],
                },
                pageData: {
                  sessions: {
                    "1410": [
                      {
                        sid: "8793",
                        cid: 1410,
                        mid: "OBEP2T",
                        showTime: options.showTime ?? "2026-12-17T19:15",
                        areas: [
                          {
                            label: "NORMAL",
                            sAvail: options.sAvail ?? 20,
                            sTotal: 100,
                            price: 420,
                            statusColor: (options.sAvail ?? 20) > 0 ? "G" : "R",
                          },
                        ],
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
  };
  return `<html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    payload
  )}</script></head><body></body></html>`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Monitoring Adapters & Matching Rules", () => {
  it("reports WAITING when shows are sold out or closed (sAvail <= 0)", () => {
    const html = buildDistrictHtml({ sAvail: -1, statusColor: "R" });
    const res = parseDistrictHtml(
      html,
      makeTarget(),
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      50
    );
    expect(res.status).toBe("WAITING");
    expect(res.matchedShowtimes).toHaveLength(0);
  });

  it("reports OPEN when movie, city, theatre, date, language, format, and seats match", () => {
    const html = buildDistrictHtml({ sAvail: 35, statusColor: "G" });
    const res = parseDistrictHtml(
      html,
      makeTarget(),
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      45
    );
    expect(res.status).toBe("OPEN");
    expect(res.matchedShowtimes).toHaveLength(1);
    expect(res.matchedShowtimes[0].availableSeats).toBe(35);
    expect(res.bookingUrl).toContain("district.in");
  });

  it("rejects wrong theatre mapping (PVR Forum Mall != PVR Orion Mall)", () => {
    const html = buildTicketNewHtml({
      cinemaName: "PVR Forum Mall, Koramangala",
      cinemaAddress: "Hosur Road, Koramangala, Bengaluru",
    });
    const res = parseTicketNewMovieHtml(
      html,
      makeTarget({ theatreName: "PVR Orion Mall", theatreLocation: "Rajajinagar" }),
      "https://ticketnew.com/movies/avengers-doomsday-movie-detail-176735",
      40
    );
    expect(res.status).toBe("WAITING");
    expect(res.matchedShowtimes).toHaveLength(0);
  });

  it("rejects theatre in wrong city even if mall name matches", () => {
    const html = buildTicketNewHtml({
      cinemaName: "PVR Orion Mall",
      cinemaAddress: "Sector 18, Noida, Uttar Pradesh",
    });
    const res = parseTicketNewMovieHtml(
      html,
      makeTarget({ city: "Bengaluru", theatreLocation: null }),
      "https://ticketnew.com/movies/avengers-doomsday-movie-detail-176735",
      40
    );
    expect(res.status).toBe("WAITING");
  });

  it("rejects incorrect date, movie title, and format", () => {
    const wrongDate = parseDistrictHtml(
      buildDistrictHtml({ showDate: "2026-12-18" }),
      makeTarget({ targetDate: "2026-12-17" }),
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      30
    );
    expect(wrongDate.status).toBe("WAITING");

    const wrongMovie = parseTicketNewMovieHtml(
      buildTicketNewHtml({ movieName: "Ramayana" }),
      makeTarget({ movieTitle: "Avengers: Doomsday" }),
      "https://ticketnew.com/movies/ramayana-movie-detail-176276",
      30
    );
    expect(wrongMovie.status).toBe("WAITING");

    const wrongFormat = parseTicketNewMovieHtml(
      buildTicketNewHtml({ format: "2D" }),
      makeTarget({ format: "IMAX 3D" }),
      "https://ticketnew.com/movies/avengers-doomsday-movie-detail-176735",
      30
    );
    expect(wrongFormat.status).toBe("WAITING");
  });

  it("honestly marks BookMyShow UNSUPPORTED and PVR INOX NEEDS_CONFIGURATION when unconfigured", async () => {
    const bms = new BookMyShowAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    const pvr = new PVRInoxAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });

    expect(bms.getCapability().supportLevel).toBe("UNSUPPORTED");
    expect(pvr.getCapability().supportLevel).toBe("NEEDS_CONFIGURATION");

    const bmsRes = await bms.checkAvailability(makeTarget());
    const pvrRes = await pvr.checkAvailability(makeTarget());

    expect(bmsRes.status).toBe("ERROR");
    expect(bmsRes.supported).toBe(false);
    expect(pvrRes.status).toBe("ERROR");
    expect(pvrRes.supported).toBe(false);
  });

  it("never treats Cloudflare 403 / CAPTCHA pages as WAITING or OPEN", () => {
    const cfHtml = "<html><head><title>Attention Required! | Cloudflare</title></head></html>";
    const res = evaluateBookMyShowHttpResponse(
      403,
      cfHtml,
      makeTarget(),
      "https://in.bookmyshow.com",
      25
    );
    expect(res.status).toBe("ERROR");
    expect(res.errorMessage).toMatch(/403|Cloudflare/i);
  });

  it("handles network timeout gracefully as temporary ERROR", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("The operation was aborted due to timeout"));
    const adapter = new DistrictAdapter({ timeoutMs: 1000, userAgent: "Test/1.0" });
    const res = await adapter.checkAvailability(
      makeTarget({
        verifiedBookingUrl:
          "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      })
    );
    expect(res.status).toBe("ERROR");
    expect(res.isTemporaryError).toBe(true);
  });

  it("prevents duplicate opening events and survives worker restart with stale lock recovery", async () => {
    const prisma = createMockPrisma();
    await prisma.appSettings.create({
      data: {
        id: "default",
        alertEmail: "me@gmail.com",
        emailNotificationsEnabled: true,
      },
    });

    const tracker = await prisma.tracker.create({
      data: {
        movieTitle: "Avengers: Doomsday",
        city: "Bengaluru",
        language: "English",
        format: "IMAX 3D",
        targetDate: new Date("2026-12-17T00:00:00.000Z"),
        status: "ACTIVE",
        currentState: "WAITING",
        checkIntervalSeconds: 120,
        stopAfterTargetDate: true,
        stopAfterFirstAlert: false,
        nextCheckAt: new Date(Date.now() - 1000),
        // Simulate a crashed worker that left a stale lock 10 minutes ago
        lockedAt: new Date(Date.now() - 10 * 60 * 1000),
        lockedBy: "crashed-worker",
      },
    });
    const theatre = await prisma.trackerTheatre.create({
      data: { trackerId: tracker.id, theatreName: "PVR Orion Mall", city: "Bengaluru" },
    });
    await prisma.trackerPlatform.create({
      data: { trackerId: tracker.id, platform: "TICKETNEW", enabled: true },
    });
    await prisma.platformTarget.create({
      data: {
        trackerId: tracker.id,
        theatreId: theatre.id,
        platform: "TICKETNEW",
        verifiedBookingUrl: "https://ticketnew.com/movies/avengers-doomsday-movie-detail-176735",
        lastStatus: "WAITING",
      },
    });

    const sentEmails: unknown[] = [];
    const mockTransport = {
      async send(req: unknown) {
        sentEmails.push(req);
        return { ok: true, messageId: "msg_e2e_1" };
      },
    };
    const notifier = new ResendNotifier(prisma, mockTransport, "ShowWatch <alerts@showwatch.test>");
    const processor = new AvailabilityProcessor(prisma, notifier, "me@gmail.com");

    const tnAdapter = new TicketNewAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    vi.spyOn(tnAdapter, "checkAvailability").mockResolvedValue({
      platform: "TICKETNEW",
      status: "OPEN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: "https://ticketnew.com/movies/avengers-doomsday-movie-detail-176735",
      isDeepLink: true,
      matchedShowtimes: [{ showTime: "2026-12-17T19:15", availableSeats: 20 }],
      evidenceReference: "ticketnew_open_shows:1",
      responseTimeMs: 42,
    });

    const dummyBms = new BookMyShowAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    const dummyPvr = new PVRInoxAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    const dummyDist = new DistrictAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });

    const env: any = {
      NODE_ENV: "test",
      WORKER_NAME: "worker-restarted",
      DEFAULT_CHECK_INTERVAL_SECONDS: 120,
      WORKER_POLL_MS: 5000,
      WORKER_MAX_CONCURRENCY: 3,
      HTTP_TIMEOUT_MS: 5000,
      LOG_RETENTION_DAYS: 14,
      SCRAPER_USER_AGENT: "Test/1.0",
    };

    const engine = new MonitoringEngine(
      prisma,
      env,
      {
        BOOKMYSHOW: dummyBms,
        PVR_INOX: dummyPvr,
        DISTRICT: dummyDist,
        TICKETNEW: tnAdapter,
      },
      new PlatformRateLimiter({ BOOKMYSHOW: 60, PVR_INOX: 60, DISTRICT: 60, TICKETNEW: 60 }),
      processor,
      notifier
    );

    // Tick 1: recovers stale lock, detects OPEN, sends 1 email
    await engine.runTick();
    // Tick 2: make tracker due again; must NOT send a duplicate email!
    await prisma.tracker.update({
      where: { id: tracker.id },
      data: { nextCheckAt: new Date(Date.now() - 1000) },
    });
    await engine.runTick();

    expect(sentEmails).toHaveLength(1);
    expect(prisma._store.availabilityEvents).toHaveLength(1);
    expect(prisma._store.notifications).toHaveLength(1);
    expect(prisma._store.trackers[0].lockedBy).toBeNull();
  });

  it("processes all due trackers in one-shot --once cron mode and marks CRON_IDLE", async () => {
    const prisma = createMockPrisma();
    await prisma.appSettings.create({
      data: {
        id: "default",
        alertEmail: "me@gmail.com",
        emailNotificationsEnabled: true,
      },
    });

    for (let i = 1; i <= 4; i++) {
      const trk = await prisma.tracker.create({
        data: {
          movieTitle: `Movie ${i}`,
          city: "Bengaluru",
          targetDate: new Date("2026-12-17T00:00:00.000Z"),
          status: "ACTIVE",
          currentState: "WAITING",
          checkIntervalSeconds: 120,
          stopAfterTargetDate: true,
          stopAfterFirstAlert: false,
          nextCheckAt: new Date(Date.now() - 1000),
        },
      });
      const th = await prisma.trackerTheatre.create({
        data: { trackerId: trk.id, theatreName: "PVR Orion Mall", city: "Bengaluru" },
      });
      await prisma.trackerPlatform.create({
        data: { trackerId: trk.id, platform: "DISTRICT", enabled: true },
      });
      await prisma.platformTarget.create({
        data: {
          trackerId: trk.id,
          theatreId: th.id,
          platform: "DISTRICT",
          lastStatus: "WAITING",
        },
      });
    }

    const distAdapter = new DistrictAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    vi.spyOn(distAdapter, "checkAvailability").mockResolvedValue({
      platform: "DISTRICT",
      status: "WAITING",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: "https://www.district.in/movies/",
      isDeepLink: false,
      matchedShowtimes: [],
      evidenceReference: "waiting",
      responseTimeMs: 10,
    });

    const notifier = new ResendNotifier(prisma, null, undefined);
    const processor = new AvailabilityProcessor(prisma, notifier, "me@gmail.com");
    const engine = new MonitoringEngine(
      prisma,
      {
        NODE_ENV: "test",
        WORKER_NAME: "github-actions-cron",
        DEFAULT_CHECK_INTERVAL_SECONDS: 120,
        WORKER_POLL_MS: 5000,
        WORKER_MAX_CONCURRENCY: 2, // 4 trackers -> 2 batches inside runOnce()
        HTTP_TIMEOUT_MS: 5000,
        LOG_RETENTION_DAYS: 14,
        SCRAPER_USER_AGENT: "Test/1.0",
        ENABLE_PVR_PLAYWRIGHT: false,
      },
      {
        BOOKMYSHOW: new BookMyShowAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" }),
        PVR_INOX: new PVRInoxAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" }),
        DISTRICT: distAdapter,
        TICKETNEW: new TicketNewAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" }),
      },
      new PlatformRateLimiter({ BOOKMYSHOW: 60, PVR_INOX: 60, DISTRICT: 60, TICKETNEW: 60 }),
      processor,
      notifier
    );

    await engine.runOnce();

    expect(prisma._store.monitoringLogs).toHaveLength(4);
    expect(prisma._store.workerHeartbeats[0].status).toBe("CRON_IDLE");
    expect(prisma._store.trackers.every((t: any) => t.lockedBy === null)).toBe(true);
  });

  it("matches all 54 verified Chennai theatres and deduplicates HTTP fetches across theatres", async () => {
    clearHttpFetchCache();
    expect(CHENNAI_THEATRES.length).toBe(54);

    // Spot-check sponsored & tech-spec decorated District names against clean directory entries
    const sampleDistrictDecorated: Array<[string, string, string]> = [
      ["PVR Sathyam", "Royapettah", "PVR Sathyam, Royapettah, Chennai"],
      ["PVR Escape Express Avenue", "Royapettah", "HDFC Millennia PVR Escape-Express Avenue Mall, Chennai"],
      ["INOX Phoenix Market City", "Velachery", "INOX Phoenix Market City (formerly Jazz Cinemas), Velachery, Chennai"],
      ["Sangam Cinemas", "Kilpauk", "Sangam Cinemas (4K RGB Laser Dolby Atmos 64CH | Couple Sofa), Kilpauk, Chennai"],
      ["Vettri Theatres", "Chrompet", "Vettri Theatres RGB Laser, Chrompet, Chennai"],
      ["PVR Palazzo Nexus Vijaya Mall", "Vadapalani", "PVR Palazzo, The Nexus Vijaya Mall, Chennai"],
    ];
    for (const [tName, tLoc, liveName] of sampleDistrictDecorated) {
      expect(matchesTheatre(liveName, `${tLoc}, Chennai`, tName, tLoc, "Chennai")).toBe(true);
    }

    // Verify 1 HTTP fetch serves multiple Chennai theatres from the 60s response cache
    const html = buildDistrictHtml({
      cinemaName: "PVR Sathyam, Royapettah, Chennai",
      cinemaAddress: "8, Thiru Vi Ka Road, Royapettah, Chennai",
      sAvail: 25,
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(html, { status: 200 })
    );
    const adapter = new DistrictAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    const sharedUrl =
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-chennai-MV176735";

    const r1 = await adapter.checkAvailability(
      makeTarget({
        city: "Chennai",
        theatreName: "PVR Sathyam",
        theatreLocation: "Royapettah",
        verifiedBookingUrl: sharedUrl,
      })
    );
    const r2 = await adapter.checkAvailability(
      makeTarget({
        city: "Chennai",
        theatreName: "AGS Cinemas",
        theatreLocation: "T. Nagar",
        verifiedBookingUrl: sharedUrl,
      })
    );

    expect(r1.status).toBe("OPEN");
    expect(r2.status).toBe("WAITING");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
