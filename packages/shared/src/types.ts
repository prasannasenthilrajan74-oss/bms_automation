import { z } from "zod";

export const PLATFORMS = ["BOOKMYSHOW", "PVR_INOX", "DISTRICT", "TICKETNEW"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_DISPLAY_NAMES: Record<Platform, string> = {
  BOOKMYSHOW: "BookMyShow",
  PVR_INOX: "PVR INOX",
  DISTRICT: "District by Zomato",
  TICKETNEW: "TicketNew",
};

export const PLATFORM_BASE_URLS: Record<Platform, string> = {
  BOOKMYSHOW: "https://in.bookmyshow.com",
  PVR_INOX: "https://www.pvrcinemas.com",
  DISTRICT: "https://www.district.in",
  TICKETNEW: "https://ticketnew.com",
};

export type AvailabilityStatus = "WAITING" | "OPEN" | "UNKNOWN" | "ERROR";

export type MonitoringStatus =
  | AvailabilityStatus
  | "PAUSED"
  | "UNSUPPORTED";

export type TrackerLifecycleStatus =
  | "ACTIVE"
  | "PAUSED"
  | "COMPLETED"
  | "EXPIRED";

export type MappingStatus =
  | "VERIFIED"
  | "UNVERIFIED"
  | "MANUAL_URL"
  | "UNSUPPORTED"
  | "INVALID";

export type PlatformSupportLevel =
  | "SUPPORTED"
  | "NEEDS_CONFIGURATION"
  | "UNSUPPORTED";

export interface PlatformCapability {
  platform: Platform;
  displayName: string;
  baseUrl: string;
  supportLevel: PlatformSupportLevel;
  method: string;
  summary: string;
  limitations: string[];
  configured: boolean;
  rateLimitPerMinute: number;
}

export interface MonitoringTarget {
  trackerId: string;
  theatreId: string;
  movieTitle: string;
  city: string;
  language?: string | null;
  format?: string | null;
  targetDate: string; // YYYY-MM-DD in Asia/Kolkata
  dateRangeStart?: string | null;
  dateRangeEnd?: string | null;
  theatreName: string;
  theatreLocation?: string | null;
  platformMovieId?: string | null;
  platformTheatreId?: string | null;
  verifiedBookingUrl?: string | null;
}

export interface MatchedShowtime {
  showTime: string;
  language?: string;
  format?: string;
  availableSeats?: number | null;
  totalSeats?: number | null;
  minPrice?: number | null;
}

export interface AvailabilityResult {
  platform: Platform;
  status: AvailabilityStatus;
  supported: boolean;
  supportLevel: PlatformSupportLevel;
  bookingUrl: string | null;
  isDeepLink: boolean;
  matchedMovieTitle?: string;
  matchedTheatreName?: string;
  matchedDate?: string;
  matchedShowtimes: MatchedShowtime[];
  evidenceReference: string;
  errorMessage?: string;
  responseTimeMs: number;
  isTemporaryError?: boolean;
  rateLimited?: boolean;
  resolvedPlatformMovieId?: string;
  resolvedPlatformTheatreId?: string;
}

export interface MonitoringAdapter {
  platform: Platform;
  getCapability(): PlatformCapability;
  checkAvailability(target: MonitoringTarget): Promise<AvailabilityResult>;
}

export const ALLOWED_BOOKING_HOSTS: Record<Platform, readonly string[]> = {
  BOOKMYSHOW: ["in.bookmyshow.com", "www.bookmyshow.com", "bookmyshow.com"],
  PVR_INOX: ["www.pvrcinemas.com", "pvrcinemas.com"],
  DISTRICT: ["www.district.in", "district.in"],
  TICKETNEW: ["ticketnew.com", "www.ticketnew.com"],
};

export const ALL_ALLOWED_BOOKING_HOSTS = new Set<string>(
  Object.values(ALLOWED_BOOKING_HOSTS).flat()
);

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd/i,
  /\.local$/i,
  /\.internal$/i,
];

export function isPrivateOrUnsafeHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (!lower) return true;
  return PRIVATE_IP_PATTERNS.some((re) => re.test(lower));
}

export function validatePlatformUrl(
  rawUrl: string,
  platform?: Platform
): { valid: true; normalizedUrl: string } | { valid: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Only HTTPS URLs are allowed" };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: "URLs with embedded credentials are not allowed" };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrUnsafeHost(host)) {
    return { valid: false, reason: "Private or local network hosts are not allowed" };
  }

  if (platform) {
    const allowed = ALLOWED_BOOKING_HOSTS[platform];
    if (!allowed.includes(host)) {
      return {
        valid: false,
        reason: `Host '${host}' is not an allowed domain for ${PLATFORM_DISPLAY_NAMES[platform]}`,
      };
    }
  } else if (!ALL_ALLOWED_BOOKING_HOSTS.has(host)) {
    return {
      valid: false,
      reason: `Host '${host}' is not in the allowed ticketing platform domain list`,
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export function formatIstDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(d) + " IST";
}

export function toIsoDateOnly(date: Date | string): string {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date;
  }
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}

export function buildAvailabilityEventKey(params: {
  trackerId: string;
  platform: Platform;
  theatreId: string;
  targetDate: string;
}): string {
  return `${params.trackerId}:${params.platform}:${params.theatreId}:${params.targetDate}:OPEN`;
}

// --- Zod Validation Schemas ---

export const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(256),
});

export const theatreInputSchema = z.object({
  theatreName: z.string().trim().min(2).max(200),
  theatreLocation: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(2).max(100).optional(),
  platformTheatreId: z.string().trim().max(100).optional().nullable(),
  platformUrls: z
    .object({
      BOOKMYSHOW: z.string().trim().url().max(1000).optional().or(z.literal("")),
      PVR_INOX: z.string().trim().url().max(1000).optional().or(z.literal("")),
      DISTRICT: z.string().trim().url().max(1000).optional().or(z.literal("")),
      TICKETNEW: z.string().trim().url().max(1000).optional().or(z.literal("")),
    })
    .partial()
    .optional(),
});

export const createTrackerSchema = z
  .object({
    movieTitle: z.string().trim().min(1).max(200),
    city: z.string().trim().min(2).max(100),
    language: z.string().trim().max(80).optional().nullable(),
    format: z.string().trim().max(60).optional().nullable(),
    targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
    dateRangeStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
    dateRangeEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .nullable(),
    theatres: z.array(theatreInputSchema).min(1).max(150),
    platforms: z.array(z.enum(PLATFORMS)).min(1).max(4),
    enabled: z.boolean().optional().default(true),
    checkIntervalSeconds: z.number().int().min(60).max(86400).optional().default(120),
    stopAfterTargetDate: z.boolean().optional().default(true),
    stopAfterFirstAlert: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    for (let i = 0; i < data.theatres.length; i++) {
      const urls = data.theatres[i]?.platformUrls;
      if (!urls) continue;
      for (const platform of PLATFORMS) {
        const val = urls[platform];
        if (val && val.trim().length > 0) {
          const check = validatePlatformUrl(val, platform);
          if (!check.valid) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["theatres", i, "platformUrls", platform],
              message: check.reason,
            });
          }
        }
      }
    }
    if (data.dateRangeStart && data.dateRangeEnd && data.dateRangeStart > data.dateRangeEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dateRangeEnd"],
        message: "dateRangeEnd must be on or after dateRangeStart",
      });
    }
  });

export const updateTrackerSchema = z.object({
  movieTitle: z.string().trim().min(1).max(200).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  language: z.string().trim().max(80).optional().nullable(),
  format: z.string().trim().max(60).optional().nullable(),
  targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateRangeStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  dateRangeEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  checkIntervalSeconds: z.number().int().min(60).max(86400).optional(),
  stopAfterTargetDate: z.boolean().optional(),
  stopAfterFirstAlert: z.boolean().optional(),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(4).optional(),
  theatres: z.array(theatreInputSchema).min(1).max(150).optional(),
});

export const updateSettingsSchema = z.object({
  alertEmail: z.string().trim().email().max(254).optional(),
  defaultCity: z.string().trim().min(2).max(100).optional(),
  defaultIntervalSeconds: z.number().int().min(60).max(86400).optional(),
  emailNotificationsEnabled: z.boolean().optional(),
  stopAfterFirstAlertDefault: z.boolean().optional(),
  stopAfterTargetDateDefault: z.boolean().optional(),
  logRetentionDays: z.number().int().min(1).max(90).optional(),
  currentPassword: z.string().min(1).max(256).optional(),
  newPassword: z.string().min(10).max(256).optional(),
});
