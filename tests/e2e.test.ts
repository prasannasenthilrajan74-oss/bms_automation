import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../apps/api/src/app.js";
import {
  BookMyShowAdapter,
  DistrictAdapter,
  PVRInoxAdapter,
  TicketNewAdapter,
} from "../worker/src/adapters/index.js";
import { AvailabilityProcessor } from "../worker/src/detector/availabilityProcessor.js";
import { ResendNotifier } from "../worker/src/notifications/resendNotifier.js";
import { PlatformRateLimiter } from "../worker/src/rateLimit/platformLimiter.js";
import { MonitoringEngine } from "../worker/src/scheduler/monitoringEngine.js";
import { createMockPrisma } from "./helpers/mockPrisma.js";

describe("End-to-End Flow: Create Tracker -> Monitor -> Detect Opening -> Email -> Dashboard", () => {
  it("completes full lifecycle using mock platform responses without sending real emails", async () => {
    const prisma = createMockPrisma();
    const apiEnv = {
      NODE_ENV: "test" as const,
      PORT: 4000,
      CORS_ORIGIN: "http://localhost:5173",
      SESSION_SECRET: "e2e-session-secret-that-is-at-least-32-chars",
      SESSION_TTL_HOURS: 24,
      COOKIE_NAME: "showwatch_session",
      COOKIE_CROSS_SITE: false,
      OWNER_EMAIL: "owner@example.com",
      OWNER_PASSWORD: "SuperStrongPassword123!",
      ALERT_EMAIL: "personal.alerts@gmail.com",
      DEFAULT_CHECK_INTERVAL_SECONDS: 120,
    };

    const { app, authService } = createApp({ prisma, env: apiEnv });
    await authService.ensureBootstrapOwner();

    // 1. Authenticate
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "SuperStrongPassword123!" });
    expect(loginRes.status).toBe(200);
    const cookie = loginRes.headers["set-cookie"][0];

    // 2. Create tracker via API
    const createRes = await request(app)
      .post("/api/trackers")
      .set("Cookie", cookie)
      .send({
        movieTitle: "Avengers: Doomsday",
        city: "Bengaluru",
        language: "English",
        format: "IMAX 3D",
        targetDate: "2026-12-17",
        theatres: [
          {
            theatreName: "PVR Orion Mall",
            theatreLocation: "Rajajinagar",
            platformUrls: {
              DISTRICT:
                "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
            },
          },
        ],
        platforms: ["DISTRICT", "TICKETNEW"],
        enabled: true,
        checkIntervalSeconds: 120,
        stopAfterTargetDate: true,
        stopAfterFirstAlert: false,
      });

    expect(createRes.status).toBe(201);
    const trackerId = createRes.body.tracker.id;

    // 3. Run worker monitoring cycle with simulated opening on District and waiting on TicketNew
    const deliveredEmails: Array<{ to: string; subject: string; html: string }> = [];
    const mockTransport = {
      async send(req: any) {
        deliveredEmails.push({ to: req.to, subject: req.subject, html: req.html });
        return { ok: true, messageId: "re_e2e_ok" };
      },
    };

    const districtAdapter = new DistrictAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });
    const ticketNewAdapter = new TicketNewAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" });

    vi.spyOn(districtAdapter, "checkAvailability").mockResolvedValue({
      platform: "DISTRICT",
      status: "OPEN",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl:
        "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      isDeepLink: true,
      matchedMovieTitle: "Avengers: Doomsday",
      matchedTheatreName: "PVR INOX Orion Mall, Rajajinagar, Bengaluru",
      matchedDate: "2026-12-17",
      matchedShowtimes: [
        { showTime: "2026-12-17T19:30:00", language: "English", format: "IMAX 3D", availableSeats: 48 },
      ],
      evidenceReference: "district_open_shows:1",
      responseTimeMs: 40,
    });

    vi.spyOn(ticketNewAdapter, "checkAvailability").mockResolvedValue({
      platform: "TICKETNEW",
      status: "WAITING",
      supported: true,
      supportLevel: "SUPPORTED",
      bookingUrl: "https://ticketnew.com/movies/bengaluru",
      isDeepLink: false,
      matchedShowtimes: [],
      evidenceReference: "ticketnew_waiting",
      responseTimeMs: 35,
    });

    const notifier = new ResendNotifier(
      prisma,
      mockTransport,
      "ShowWatch <alerts@showwatch.example.com>"
    );
    const processor = new AvailabilityProcessor(
      prisma,
      notifier,
      apiEnv.ALERT_EMAIL
    );

    const engine = new MonitoringEngine(
      prisma,
      {
        NODE_ENV: "test",
        WORKER_NAME: "e2e-worker",
        DEFAULT_CHECK_INTERVAL_SECONDS: 120,
        WORKER_POLL_MS: 5000,
        WORKER_MAX_CONCURRENCY: 3,
        HTTP_TIMEOUT_MS: 5000,
        LOG_RETENTION_DAYS: 14,
        SCRAPER_USER_AGENT: "Test/1.0",
        ENABLE_PVR_PLAYWRIGHT: false,
      },
      {
        BOOKMYSHOW: new BookMyShowAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" }),
        PVR_INOX: new PVRInoxAdapter({ timeoutMs: 5000, userAgent: "Test/1.0" }),
        DISTRICT: districtAdapter,
        TICKETNEW: ticketNewAdapter,
      },
      new PlatformRateLimiter({ BOOKMYSHOW: 60, PVR_INOX: 60, DISTRICT: 60, TICKETNEW: 60 }),
      processor,
      notifier
    );

    await engine.updateHeartbeat("RUNNING");
    await engine.runTick();

    // 4. Verify notification was generated and dispatched
    expect(deliveredEmails).toHaveLength(1);
    expect(deliveredEmails[0].to).toBe("personal.alerts@gmail.com");
    expect(deliveredEmails[0].subject).toBe(
      "🎟️ Tickets Open! Avengers: Doomsday — PVR Orion Mall"
    );
    expect(deliveredEmails[0].html).toContain(
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735"
    );

    // 5. Verify dashboard & history API endpoints reflect the opening
    const statusRes = await request(app)
      .get("/api/monitoring/status")
      .set("Cookie", cookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.summary.activeTrackers).toBe(1);
    expect(statusRes.body.summary.openBookings).toBe(1);
    expect(statusRes.body.workerHealth.healthy).toBe(true);

    const historyRes = await request(app)
      .get("/api/monitoring/history")
      .set("Cookie", cookie);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.history).toHaveLength(1);
    expect(historyRes.body.history[0].notification.deliveryStatus).toBe("SENT");

    const trackerRes = await request(app)
      .get(`/api/trackers/${trackerId}`)
      .set("Cookie", cookie);
    expect(trackerRes.status).toBe(200);
    expect(trackerRes.body.tracker.currentState).toBe("OPEN");
  });
});
