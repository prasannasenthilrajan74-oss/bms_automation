# ShowWatch — Private Multi-Platform Movie Ticket Availability Tracker

ShowWatch is a private, single-user web application and cloud monitoring worker that watches movie ticket booking openings across Indian ticketing platforms and sends an immediate email alert via **Resend** to your personal Gmail account when tickets open for your exact movie, city, theatre, and date.

> **Personal Use Only:** There is no public registration, multi-user tenancy, billing, or SaaS logic. Access is protected by a single owner account, bcrypt-hashed passwords, and HTTP-only database-backed session cookies.

---

## Architecture & Monorepo Structure

```text
showwatch/
├── .github/workflows/
│   └── monitor.yml   # $0 scheduled cron check via GitHub Actions (--once mode)
├── apps/
│   ├── web/          # React + TypeScript + Vite + Tailwind + TanStack Query (Vercel Hobby)
│   └── api/          # Express + TypeScript + Zod + Prisma REST API (Render Free Web Service)
├── worker/           # Monitoring engine (--once cron or continuous daemon) + Resend notifier
├── packages/
│   └── shared/       # Shared TypeScript types, Zod schemas, SSRF/URL validators, IST helpers
├── prisma/
│   ├── schema.prisma # PostgreSQL schema
│   └── migrations/   # Automated production migrations
├── tests/            # Unit, security, email, and E2E Vitest suites
├── .env.example
├── render.yaml       # Render Free Web Service Blueprint
└── README.md
```

---

## Platform Integration Capabilities & Limitations

ShowWatch investigates and enforces permitted integration methods only. It **never** bypasses Cloudflare, CAPTCHAs, login walls, or anti-bot protections, and never treats blocks or network errors as tickets being unavailable.

| Platform | Support Status | Integration Method | Notes & Limitations |
| :--- | :--- | :--- | :--- |
| **District by Zomato** (`district.in`) | `SUPPORTED` | Public SSR HTML (`__NEXT_DATA__`) + Official XML Sitemaps | `robots.txt` explicitly allows `/` and exposes `sitemap-movie-detail-pages.xml` on `cdn.district.in`. Respects `Disallow: /*?` (no query-string URLs). |
| **TicketNew** (`ticketnew.com`) | `SUPPORTED` | Public SSR HTML (`__NEXT_DATA__`) | City movie listings and movie detail pages embed structured showtimes, languages, formats, cinemas, and seat counts (`sAvail`). |
| **PVR INOX** (`pvrcinemas.com`) | `NEEDS_CONFIGURATION` | Client-side SPA / Optional `PVR_FEED_URL` | No official public API; direct HTTP requests return a minimal SPA shell without showtime JSON. PVR & INOX cinemas are generally listed on **District** and **TicketNew**. |
| **BookMyShow** (`in.bookmyshow.com`) | `UNSUPPORTED` | Cloudflare-gated / Optional `BOOKMYSHOW_FEED_URL` | No official public API; automated HTTP requests receive Cloudflare HTTP `403` challenges. ShowWatch does not bypass Cloudflare and marks this `UNSUPPORTED` unless an authorized feed URL is configured. |

---

## \$0 / Month Free Cloud Stack (No Credit Card Required)

ShowWatch is configured to deploy across free-tier services without requiring any payments:

| Service | Role | Cost | Key Limits & Notes |
| :--- | :--- | :--- | :--- |
| **Vercel (Hobby)** | React Frontend | **\$0/mo** | Free for personal **private** GitHub repos under your personal GitHub account (not a GitHub Organization). **Important:** Vercel Hobby checks that the Git commit author matches your Vercel Hobby owner account. |
| **Supabase (Free)** | PostgreSQL Database | **\$0/mo** | 500 MB storage, does not expire after 30 days. Pauses after 7 days of zero DB queries, which stays active automatically while the cron monitor runs. |
| **Render (Free Web Service)** | Express REST API | **\$0/mo** | 750 hrs/mo. Sleeps after 15 minutes of dashboard inactivity (~30–60s cold start when you open the web UI). |
| **GitHub Actions** | Scheduled Monitor (`--once`) | **\$0/mo** | Configured in [monitor.yml](file:///c:/Users/prasa/Bms%20bot/.github/workflows/monitor.yml) at every **30 minutes** (`*/30 * * * *`, ~1,440 min/mo) to stay inside GitHub's 2,000 free Linux min/mo limit for private repos. (On a public repo, GitHub Actions minutes are unlimited and can run every 5 minutes `*/5 * * * *`.) |
| **Resend (Free)** | Gmail Alerts | **\$0/mo** | 3,000 emails/mo (100/day). Without buying a domain, use `ShowWatch <onboarding@resend.dev>` — Resend **only** permits sending to the exact Gmail address registered on your Resend account. |

> **Upgrade Option Later:** If you ever want true 2-minute continuous checking without GitHub Actions cron jitter, run `npm run start --workspace=@showwatch/worker` on an always-on host (e.g., Render Starter Worker at \$7/mo or a spare Linux machine/Raspberry Pi).

---

## Free Cloud Deployment Instructions (Step by Step)

### Step 1 — Create Free Supabase PostgreSQL
1. Create a project on [Supabase](https://supabase.com) (Free plan, no card required).
2. Go to **Project Settings -> Database -> Connection string -> URI** and select **Session Pooler** (port `5432`, IPv4 compatible — *important:* Render Free and GitHub Actions use IPv4, whereas Supabase's direct `db.*.supabase.co` host is IPv6-only).
   - Format: `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`

### Step 2 — Create Free Resend Account
1. Sign up on [Resend](https://resend.com) using the **exact personal Gmail address** where you want to receive alerts.
2. Create an API key (`RESEND_API_KEY`).
3. Leave `EMAIL_FROM` as `ShowWatch <onboarding@resend.dev>` (no custom domain needed when emailing your own Resend account Gmail).

### Step 3 — Deploy Backend API to Render (Free)
1. In Render, click **New -> Blueprint** and connect your GitHub repository (`render.yaml` deploys `showwatch-api` on `plan: free`).
2. Fill in the environment variables:
   - `DATABASE_URL`: your Supabase Session Pooler URI (from Step 1)
   - `OWNER_EMAIL` & `OWNER_PASSWORD`: your private dashboard login credentials
   - `ALERT_EMAIL`: your personal Gmail address (same as your Resend account)
   - `RESEND_API_KEY`: your Resend key
   - `CORS_ORIGIN`: temporary placeholder (update with your Vercel URL after Step 4)
3. Verify `https://<your-api>.onrender.com/health` returns `{"status":"ok"}`.

### Step 4 — Deploy Frontend to Vercel (Free, Private Personal Repo OK)
1. Sign in to [Vercel](https://vercel.com) with your personal GitHub account (`prasannasenthilrajan74-oss`).
2. Import your private personal GitHub repo on the **Hobby** plan:
   - **Root Directory:** `apps/web`
   - **Build Command:** `cd ../.. && npm install && npm run build --workspace=@showwatch/shared && npm run build --workspace=@showwatch/web`
   - **Output Directory:** `dist`
3. Add environment variable:
   - `VITE_API_URL=https://<your-api>.onrender.com`
4. Copy your deployed Vercel URL (e.g. `https://bms-automation.vercel.app`) into `CORS_ORIGIN` on `showwatch-api` in Render (no trailing slash).

### Step 5 — Enable Automated Monitoring in GitHub Actions
1. In your GitHub repo, go to **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
   - `DATABASE_URL` (your Supabase Session Pooler URI)
   - `ALERT_EMAIL` (your personal Gmail)
   - `RESEND_API_KEY` (your Resend API key)
   - *(Optional)* `EMAIL_FROM` (defaults to `ShowWatch <onboarding@resend.dev>`)
2. Go to the **Actions** tab and enable workflows (and optionally click **Run workflow** on **ShowWatch Availability Monitor** to verify immediately).

---

## Local Development & Testing

```bash
cp .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate:deploy
npm run owner:init

# Run all automated tests (mock fixtures, no live scraping or real emails)
npm test

# Typecheck & build all workspaces
npm run typecheck
npm run build
```

---

## Troubleshooting Guide

- **Vercel Hobby rejects private repo deployment ("Git author does not have access"):**
  - Vercel Hobby requires the commit author email to belong to your personal Vercel/GitHub account. Ensure `git config user.email` matches an email verified on your GitHub/Vercel account (or deploy manually via `npx vercel --prod`).
- **`ENETUNREACH` / IPv6 error connecting to Supabase from Render or GitHub Actions:**
  - Switch `DATABASE_URL` from the Direct connection (`db.*.supabase.co`) to the **Session Pooler** URI (`*.pooler.supabase.com:5432`).
- **Login fails / cookie not persisting between Vercel and Render:**
  - Ensure `CORS_ORIGIN` on Render equals your exact Vercel URL (`https://...`, no trailing slash) and `COOKIE_CROSS_SITE="true"`.
- **Resend returns `403` when using `onboarding@resend.dev`:**
  - Confirm `ALERT_EMAIL` matches the exact Gmail address registered on your Resend account.
