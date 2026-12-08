import { describe, expect, it } from "vitest";
import { buildOpeningEmail } from "../worker/src/notifications/emailTemplate.js";
import { ResendNotifier } from "../worker/src/notifications/resendNotifier.js";
import { AvailabilityProcessor } from "../worker/src/detector/availabilityProcessor.js";
import { createMockPrisma } from "./helpers/mockPrisma.js";

describe("Email Notification System", () => {
  it("formats subject, IST time, movie/theatre details, and verified booking URL safely", () => {
    const built = buildOpeningEmail({
      movieTitle: "Avengers: Doomsday",
      theatreName: "PVR Orion Mall",
      city: "Bengaluru",
      platform: "DISTRICT",
      showDate: "2026-12-17",
      language: "English",
      format: "IMAX 3D",
      detectedAt: new Date("2026-12-10T10:30:00.000Z"),
      bookingUrl: "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
      isDeepLink: true,
    });

    expect(built.subject).toBe("🎟️ Tickets Open! Avengers: Doomsday — PVR Orion Mall");
    expect(built.text).toContain("Movie: Avengers: Doomsday");
    expect(built.text).toContain("Theatre: PVR Orion Mall");
    expect(built.text).toContain("Platform: District by Zomato");
    expect(built.text).toContain("Booking Status: OPEN");
    expect(built.text).toContain("IST");
    expect(built.html).toContain("Book Tickets");
    expect(built.safeBookingUrl).toBe(
      "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735"
    );
  });

  it("rejects untrusted or malicious URLs in email buttons and falls back safely", () => {
    const built = buildOpeningEmail({
      movieTitle: "Test Movie",
      theatreName: "Test Theatre",
      city: "Mumbai",
      platform: "TICKETNEW",
      showDate: "2026-12-20",
      detectedAt: new Date(),
      bookingUrl: "https://evil-phishing.example.com/steal",
      isDeepLink: true,
    });

    expect(built.safeBookingUrl).toBe("https://ticketnew.com");
    expect(built.html).not.toContain("evil-phishing.example.com");
  });

  it("sends no email while WAITING, sends 1 per platform opening, and retries on provider failure", async () => {
    const prisma = createMockPrisma();
    await prisma.appSettings.create({
      data: {
        id: "default",
        alertEmail: "owner.personal@gmail.com",
        emailNotificationsEnabled: true,
      },
    });

    const tracker = await prisma.tracker.create({
      data: {
        movieTitle: "Dune: Messiah",
        city: "Bengaluru",
        language: "English",
        format: "IMAX",
        targetDate: new Date("2026-12-17T00:00:00.000Z"),
        status: "ACTIVE",
        currentState: "WAITING",
        checkIntervalSeconds: 120,
        stopAfterTargetDate: true,
        stopAfterFirstAlert: false,
      },
    });
    const theatre = await prisma.trackerTheatre.create({
      data: { trackerId: tracker.id, theatreName: "INOX Mantri Square", city: "Bengaluru" },
    });
    const ptDist = await prisma.platformTarget.create({
      data: {
        trackerId: tracker.id,
        theatreId: theatre.id,
        platform: "DISTRICT",
        lastStatus: "WAITING",
        consecutiveFailures: 0,
      },
    });
    const ptTn = await prisma.platformTarget.create({
      data: {
        trackerId: tracker.id,
        theatreId: theatre.id,
        platform: "TICKETNEW",
        lastStatus: "WAITING",
        consecutiveFailures: 0,
      },
    });

    let failNext = false;
    const sent: Array<{ to: string; subject: string; idempotencyKey: string }> = [];
    const transport = {
      async send(req: any) {
        if (failNext) {
          return { ok: false, error: "Resend temporary 503", ambiguousTimeout: true };
        }
        sent.push({
          to: req.to,
          subject: req.subject,
          idempotencyKey: req.idempotencyKey,
        });
        return { ok: true, messageId: `re_${sent.length}` };
      },
    };

    const notifier = new ResendNotifier(
      prisma,
      transport,
      "ShowWatch <alerts@verified.example.com>"
    );
    const processor = new AvailabilityProcessor(
      prisma,
      notifier,
      "owner.personal@gmail.com"
    );

    // 1. WAITING -> zero emails
    await processor.recordAndProcess(
      {
        tracker,
        theatre,
        platformTarget: ptDist,
        target: {
          trackerId: tracker.id,
          theatreId: theatre.id,
          movieTitle: tracker.movieTitle,
          city: tracker.city,
          targetDate: "2026-12-17",
          theatreName: theatre.theatreName,
        },
      },
      {
        platform: "DISTRICT",
        status: "WAITING",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: "https://www.district.in/movies/",
        isDeepLink: false,
        matchedShowtimes: [],
        evidenceReference: "waiting",
        responseTimeMs: 20,
      }
    );
    expect(sent).toHaveLength(0);

    // 2. DISTRICT opens (with transient email provider failure first, then outbox retry)
    failNext = true;
    const distOpenRes = await processor.recordAndProcess(
      {
        tracker,
        theatre,
        platformTarget: ptDist,
        target: {
          trackerId: tracker.id,
          theatreId: theatre.id,
          movieTitle: tracker.movieTitle,
          city: tracker.city,
          targetDate: "2026-12-17",
          theatreName: theatre.theatreName,
        },
      },
      {
        platform: "DISTRICT",
        status: "OPEN",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: "https://www.district.in/movies/dune-messiah-movie-tickets-in-bengaluru-MV123",
        isDeepLink: true,
        matchedShowtimes: [{ showTime: "2026-12-17T18:00", availableSeats: 50 }],
        evidenceReference: "open",
        responseTimeMs: 30,
      }
    );
    expect(distOpenRes.newOpeningRecorded).toBe(true);
    expect(distOpenRes.emailDispatched).toBe(false);
    expect(prisma._store.notifications[0].deliveryStatus).toBe("FAILED");

    // Simulate retry time reached and provider recovered
    failNext = false;
    prisma._store.notifications[0].nextRetryAt = new Date(Date.now() - 1000);
    await notifier.processPendingOutbox();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("owner.personal@gmail.com");
    expect(prisma._store.notifications[0].deliveryStatus).toBe("SENT");

    // 3. TICKETNEW opens later -> separate alert allowed
    const tnOpenRes = await processor.recordAndProcess(
      {
        tracker,
        theatre,
        platformTarget: ptTn,
        target: {
          trackerId: tracker.id,
          theatreId: theatre.id,
          movieTitle: tracker.movieTitle,
          city: tracker.city,
          targetDate: "2026-12-17",
          theatreName: theatre.theatreName,
        },
      },
      {
        platform: "TICKETNEW",
        status: "OPEN",
        supported: true,
        supportLevel: "SUPPORTED",
        bookingUrl: "https://ticketnew.com/movies/dune-messiah-movie-detail-123",
        isDeepLink: true,
        matchedShowtimes: [{ showTime: "2026-12-17T20:00", availableSeats: 15 }],
        evidenceReference: "open",
        responseTimeMs: 35,
      }
    );
    expect(tnOpenRes.newOpeningRecorded).toBe(true);
    expect(tnOpenRes.emailDispatched).toBe(true);
    expect(sent).toHaveLength(2);
    expect(prisma._store.notifications).toHaveLength(2);
  });
});
