# ShowWatch — Private Multi-Platform Movie Ticket Availability Tracker

ShowWatch is a private, single-user web application and 24/7 cloud monitoring worker that watches movie ticket booking openings across Indian ticketing platforms and sends an immediate email alert via **Resend** to your personal Gmail account when tickets open for your exact movie, city, theatre, and date.

> **Personal Use Only:** There is no public registration, multi-user tenancy, billing, or SaaS logic. Access is protected by a single owner account, bcrypt-hashed passwords, and HTTP-only database-backed session cookies.

---

## Architecture & Monorepo Structure

```text
showwatch/
├── apps/
│   ├── web/          # React + TypeScript + Vite + Tailwind + TanStack Query (Vercel)
│   └── api/          # Express + TypeScript + Zod + Prisma REST API (Render Web Service)
├── worker/           # Persistent 24/7 monitoring engine & Resend notifier (Render Worker)
├── packages/
│   └── shared/       # Shared TypeScript types, Zod schemas, SSRF/URL validators, IST helpers
├── prisma/
│   ├── schema.prisma # PostgreSQL schema
│   └── migrations/   # Automated production migrations
├── tests/            # Unit, security, email, and E2E Vitest suites
├── .env.example
├── render.yaml       # Render Blueprint (API + Background Worker + PostgreSQL)
└── README.md
```

---

## Platform Integration Capabilities & Limitations

ShowWatch investigates and enforces permitted integration methods only. It **never** bypasses Cloudflare, CAPTCHAs, login walls, or anti-bot protections, and never treats blocks or network errors as tickets being unavailable.

| Platform | Support Status | Integration Method | Notes & Limitations |
| :--- | :--- | :--- | :--- |
| **District by Zomato** (`district.in`) | `SUPPORTED` | Public SSR HTML (`__NEXT_DATA__`) + Official XML Sitemaps | `robots.txt` explicitly allows `/movies/` (`Allow: /`) and publishes `sitemap-movie-detail-pages.xml` on `cdn.district.in`. Respects `Disallow: /*?` (no query-string URLs). |
| **TicketNew** (`ticketnew.com`) | `SUPPORTED` | Public SSR HTML (`__NEXT_DATA__`) | City movie listings and movie detail pages embed structured showtimes, languages, formats, cinemas, and seat counts (`sAvail`). |
| **PVR INOX** (`pvrcinemas.com`) | `NEEDS_CONFIGURATION` | Client-side SPA / Optional `PVR_FEED_URL` | No official public API; direct HTTP requests return a minimal SPA shell without showtime JSON. PVR & INOX cinemas are generally listed on **District** and **TicketNew**. |
| **BookMyShow** (`in.bookmyshow.com`) | `UNSUPPORTED` | Cloudflare-gated / Optional `BOOKMYSHOW_FEED_URL` | No official public API; automated HTTP requests receive Cloudflare HTTP `403` challenges. ShowWatch does not bypass Cloudflare and marks this `UNSUPPORTED` unless an authorized feed URL is configured. |

---

## Cost Optimization & Expected Monthly Cloud Cost

ShowWatch is intentionally designed without Redis, message brokers, or unnecessary microservices—PostgreSQL handles state, job locking, deduplication, and outbox retries.

### Estimated Monthly Cost (24/7 Cloud Operation)
- **Vercel (Frontend):** **\$0/month** on Hobby plan for private personal use.
- **Resend (Email Alerts):** **\$0/month** on Free tier (up to 3,000 emails/month, requires a verified custom domain).
- **Render Web Service (Express API):** **\$0/month** (Free tier spins down on idle; wakes in ~30–50s when you open the dashboard) **or \$7/month** (Starter) for instant API responses.
- **Render Background Worker (Monitoring Engine):** **\$7/month** (Starter plan — **required** for true 24/7 monitoring).
  - *Why not free tier for the worker?* Render does not offer a free Background Worker tier, and free Web Services sleep after 15 minutes of inactivity, which would stop monitoring whenever your laptop is closed.
- **Render PostgreSQL:** **\$6–\$7/month** (`basic-256mb` persistent managed Postgres). Note: Render's free PostgreSQL expires after 30 days.

**Total realistic 24/7 production cost:** **~\$13–\$21/month** (Starter Worker + Persistent PostgreSQL, with Free Vercel + Free Resend + Free/Starter API).

---

## Local Development Setup

### 1. Prerequisites
- Node.js `>= 20`
- PostgreSQL database (local Postgres, Docker Postgres, or Neon/Render Postgres URL)

### 2. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` and fill in `DATABASE_URL`, `SESSION_SECRET`, `OWNER_EMAIL`, `OWNER_PASSWORD`, `ALERT_EMAIL`, `RESEND_API_KEY`, and `EMAIL_FROM`.

### 3. Install Dependencies & Prepare Database
```bash
npm install
npm run prisma:generate
npm run prisma:migrate:deploy
npm run owner:init
```

### 4. Run Locally (3 terminals)
```bash
# Terminal 1: Backend API
npm run dev:api

# Terminal 2: Background Worker
npm run dev:worker

# Terminal 3: React Frontend
npm run dev:web
```
Open `http://localhost:5173` and sign in with `OWNER_EMAIL` and `OWNER_PASSWORD`.

---

## Testing & Verification

All automated tests use deterministic mock platform HTML/JSON fixtures and mock email transports—**no live scraping or real emails are triggered during tests**.

```bash
# Run full test suite (Monitoring, Email, Security, E2E)
npm test

# Type-check all workspaces
npm run typecheck

# Build all workspaces for production
npm run build
```

---

## Deployment Instructions

### 1. Resend Email Setup
1. Create a Resend account and verify your sending domain (e.g. `alerts@yourdomain.com`). Do **not** use `@gmail.com` as `EMAIL_FROM`.
2. Generate a `RESEND_API_KEY` and set `ALERT_EMAIL` to your personal Gmail address.

### 2. Deploy Database, API & Worker to Render
1. Push this repository to a private GitHub repo.
2. In Render, choose **New -> Blueprint** and connect the repository (`render.yaml` configures `showwatch-db`, `showwatch-api`, and `showwatch-worker`).
3. Fill in the prompted environment variables (`CORS_ORIGIN`, `OWNER_EMAIL`, `OWNER_PASSWORD`, `ALERT_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM`).
4. Once `showwatch-api` is live, verify `https://<your-api>.onrender.com/health` returns `{"status":"ok"}`.

### 3. Deploy Frontend to Vercel
1. Import the same repository in Vercel.
2. Set **Root Directory** to `apps/web` (or install from repo root with `npm install --prefix ../.. && npm run build --workspace=@showwatch/shared && npm run build --workspace=@showwatch/web` and output directory `dist`).
   - Recommended Vercel settings when importing monorepo:
     - **Root Directory:** `apps/web`
     - **Build Command:** `cd ../.. && npm install && npm run build --workspace=@showwatch/shared && npm run build --workspace=@showwatch/web`
     - **Output Directory:** `dist`
3. Add environment variable:
   - `VITE_API_URL=https://<your-api>.onrender.com`
4. Copy your Vercel URL (e.g. `https://showwatch.vercel.app`) into `CORS_ORIGIN` on `showwatch-api` in Render, and ensure `COOKIE_CROSS_SITE="true"` on `showwatch-api`.

---

## Troubleshooting Guide

- **Login fails / cookie not sticking in production:**
  - Verify `CORS_ORIGIN` on `showwatch-api` matches your exact Vercel URL (`https://...`, no trailing slash).
  - Verify `COOKIE_CROSS_SITE="true"` and `NODE_ENV="production"` on Render so cookies are issued with `SameSite=None; Secure`.
- **Worker shows `OFFLINE` on dashboard:**
  - Check `showwatch-worker` logs in Render; confirm `DATABASE_URL` matches `showwatch-db` and `WorkerHeartbeat` rows are updating every 30s.
- **No emails received when opening detected:**
  - Check **Availability History** for the `Notification` delivery status and `lastError`.
  - Confirm `EMAIL_FROM` uses a domain verified in Resend (not `@gmail.com`), and `emailNotificationsEnabled` is checked in **Settings**.
- **BookMyShow or PVR INOX shows `UNSUPPORTED` / `NEEDS_CONFIGURATION`:**
  - This is expected by design when no authorized feed is configured. Select **District** and **TicketNew** on your tracker to monitor PVR/INOX and multiplex showtimes reliably.
