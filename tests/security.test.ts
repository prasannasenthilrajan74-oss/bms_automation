import { describe, expect, it } from "vitest";
import request from "supertest";
import { validatePlatformUrl, createTrackerSchema } from "@showwatch/shared";
import { createApp } from "../apps/api/src/app.js";
import { createMockPrisma } from "./helpers/mockPrisma.js";

function makeTestEnv() {
  return {
    NODE_ENV: "test" as const,
    PORT: 4000,
    CORS_ORIGIN: "http://localhost:5173",
    SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
    SESSION_TTL_HOURS: 24,
    COOKIE_NAME: "showwatch_session",
    COOKIE_CROSS_SITE: false,
    OWNER_EMAIL: "owner@example.com",
    OWNER_PASSWORD: "SuperStrongPassword123!",
    ALERT_EMAIL: "owner@gmail.com",
    DEFAULT_CHECK_INTERVAL_SECONDS: 120,
  };
}

describe("Security, Authentication & SSRF Protection", () => {
  it("blocks unauthorized access to protected routes", async () => {
    const prisma = createMockPrisma();
    const env = makeTestEnv();
    const { app, authService } = createApp({ prisma, env });
    await authService.ensureBootstrapOwner();

    const r1 = await request(app).get("/api/trackers");
    const r2 = await request(app).get("/api/settings");
    const r3 = await request(app).get("/api/monitoring/status");
    const r4 = await request(app).get("/api/auth/me");

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
    expect(r4.status).toBe(401);
  });

  it("rejects invalid login and expired session cookies", async () => {
    const prisma = createMockPrisma();
    const env = makeTestEnv();
    const { app, authService } = createApp({ prisma, env });
    await authService.ensureBootstrapOwner();

    const badLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "WrongPassword!" });
    expect(badLogin.status).toBe(401);

    const goodLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "SuperStrongPassword123!" });
    expect(goodLogin.status).toBe(200);
    const cookie = goodLogin.headers["set-cookie"][0];

    const meOk = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(meOk.status).toBe(200);

    // Force session expiration in DB
    prisma._store.sessions[0].expiresAt = new Date(Date.now() - 60_000);
    const meExpired = await request(app).get("/api/auth/me").set("Cookie", cookie);
    expect(meExpired.status).toBe(401);
  });

  it("blocks SSRF, private IP hosts, non-HTTPS, and untrusted domains", () => {
    expect(validatePlatformUrl("http://127.0.0.1:8080/admin").valid).toBe(false);
    expect(validatePlatformUrl("https://169.254.169.254/latest/meta-data").valid).toBe(false);
    expect(validatePlatformUrl("https://localhost/secret").valid).toBe(false);
    expect(validatePlatformUrl("javascript:alert(1)").valid).toBe(false);
    expect(validatePlatformUrl("https://attacker.com/book", "DISTRICT").valid).toBe(false);
    expect(
      validatePlatformUrl(
        "https://www.district.in/movies/avengers-doomsday-movie-tickets-in-bengaluru-MV176735",
        "DISTRICT"
      ).valid
    ).toBe(true);
  });

  it("rejects invalid tracker input via Zod", () => {
    const bad = createTrackerSchema.safeParse({
      movieTitle: "",
      city: "B",
      targetDate: "17-12-2026",
      theatres: [],
      platforms: [],
      checkIntervalSeconds: 10,
    });
    expect(bad.success).toBe(false);
  });
});
