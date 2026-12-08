import type {
  MonitoringStatus,
  Platform,
  PlatformCapability,
  PlatformSupportLevel,
  TheatreDirectoryEntry,
  TrackerLifecycleStatus,
} from "@showwatch/shared";

const CONFIGURED_API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";

// On Vercel deployments, route /api/* through same-origin vercel.json rewrites
// so HTTP-only session cookies are strictly first-party and never blocked by
// third-party cookie restrictions in Chrome/Safari/Brave/Incognito.
const API_BASE =
  typeof window !== "undefined" && window.location.hostname.endsWith(".vercel.app")
    ? ""
    : CONFIGURED_API_URL;

export function wakeBackend(): void {
  const healthUrl = CONFIGURED_API_URL
    ? `${CONFIGURED_API_URL}/health`
    : "/api/health";
  void fetch(healthUrl, { mode: "cors" }).catch(() => undefined);
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errObj = data as { error?: string; details?: unknown } | null;
    throw new ApiError(
      res.status,
      errObj?.error || `Request failed (${res.status})`,
      errObj?.details
    );
  }

  return data as T;
}

export interface OwnerUser {
  id: string;
  email: string;
}

export interface TrackerTheatreDto {
  id: string;
  trackerId: string;
  theatreName: string;
  theatreLocation: string | null;
  city: string;
}

export interface PlatformTargetDto {
  id: string;
  trackerId: string;
  theatreId: string;
  platform: Platform;
  platformMovieId: string | null;
  platformTheatreId: string | null;
  verifiedBookingUrl: string | null;
  mappingStatus: string;
  lastStatus: MonitoringStatus;
  lastCheckedAt: string | null;
  consecutiveFailures: number;
  backoffUntil: string | null;
  theatre?: TrackerTheatreDto;
}

export interface TrackerDto {
  id: string;
  movieTitle: string;
  city: string;
  language: string | null;
  format: string | null;
  targetDate: string;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  status: TrackerLifecycleStatus;
  currentState: MonitoringStatus;
  checkIntervalSeconds: number;
  stopAfterTargetDate: boolean;
  stopAfterFirstAlert: boolean;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  createdAt: string;
  updatedAt: string;
  theatres: TrackerTheatreDto[];
  platforms: Array<{ id: string; platform: Platform; enabled: boolean }>;
  platformTargets: PlatformTargetDto[];
}

export interface MonitoringStatusResponse {
  summary: {
    activeTrackers: number;
    pausedTrackers: number;
    totalTrackers: number;
    openBookings: number;
    moviesMonitored: number;
    theatresMonitored: number;
    lastSuccessfulCheck: string | null;
    nextScheduledCheck: string | null;
  };
  workerHealth: {
    healthy: boolean;
    status: string;
    workerName: string | null;
    lastHeartbeatAt: string | null;
    heartbeatAgeSeconds: number | null;
    activeJobs: number;
  };
  platformSummary: Array<{
    platform: Platform;
    totalTargets: number;
    open: number;
    waiting: number;
    error: number;
    unknown: number;
    unsupported: number;
  }>;
  recentEvents: AvailabilityHistoryItem[];
  recentLogsCount: number;
}

export interface AvailabilityHistoryItem {
  id: string;
  trackerId: string;
  platform: Platform;
  theatreId: string;
  targetDate: string;
  previousStatus: MonitoringStatus;
  newStatus: MonitoringStatus;
  detectedAt: string;
  bookingUrl: string;
  eventKey: string;
  processingState: string;
  tracker: {
    id?: string;
    movieTitle: string;
    city: string;
    language?: string | null;
    format?: string | null;
  };
  theatre: {
    id?: string;
    theatreName: string;
    theatreLocation?: string | null;
  };
  notification: {
    id: string;
    recipientEmail: string;
    subject: string;
    deliveryStatus: string;
    providerMessageId: string | null;
    attemptCount: number;
    lastError: string | null;
    sentAt: string | null;
  } | null;
}

export interface MonitoringLogItem {
  id: string;
  trackerId: string;
  platform: Platform;
  theatreId: string;
  checkedAt: string;
  status: MonitoringStatus;
  responseTimeMs: number;
  errorMessage: string | null;
  evidenceReference: string | null;
  tracker: { id: string; movieTitle: string; city: string };
  theatre: { id: string; theatreName: string };
}

export interface AppSettingsDto {
  id: string;
  alertEmail: string;
  defaultCity: string;
  defaultIntervalSeconds: number;
  emailNotificationsEnabled: boolean;
  stopAfterFirstAlertDefault: boolean;
  stopAfterTargetDateDefault: boolean;
  logRetentionDays: number;
  updatedAt: string;
  resendConfigured: boolean;
  emailFromConfigured: boolean;
}

export interface PlatformStatusItem extends PlatformCapability {
  targetCount: number;
  openCount: number;
  waitingCount: number;
  errorCount: number;
  lastCheckedAt: string | null;
  lastStatus: MonitoringStatus | null;
  lastResponseTimeMs: number | null;
  lastError: string | null;
}

export const api = {
  auth: {
    me: () => apiFetch<{ owner: OwnerUser }>("/api/auth/me"),
    login: (email: string, password: string) =>
      apiFetch<{ owner: OwnerUser; expiresAt: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }),
    logout: () =>
      apiFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  },
  trackers: {
    list: () => apiFetch<{ trackers: TrackerDto[] }>("/api/trackers"),
    get: (id: string) => apiFetch<{ tracker: TrackerDto }>(`/api/trackers/${id}`),
    create: (payload: unknown) =>
      apiFetch<{ tracker: TrackerDto }>("/api/trackers", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    update: (id: string, payload: unknown) =>
      apiFetch<{ tracker: TrackerDto }>(`/api/trackers/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    delete: (id: string) =>
      apiFetch<{ ok: boolean }>(`/api/trackers/${id}`, { method: "DELETE" }),
    pause: (id: string) =>
      apiFetch<{ tracker: TrackerDto }>(`/api/trackers/${id}/pause`, {
        method: "POST",
      }),
    resume: (id: string) =>
      apiFetch<{ tracker: TrackerDto }>(`/api/trackers/${id}/resume`, {
        method: "POST",
      }),
  },
  platforms: {
    capabilities: () =>
      apiFetch<{ capabilities: PlatformCapability[] }>("/api/platforms/capabilities"),
    theatres: (city: string) =>
      apiFetch<{ city: string; theatres: TheatreDirectoryEntry[] }>(
        `/api/platforms/theatres?city=${encodeURIComponent(city)}`
      ),
    status: () =>
      apiFetch<{ platforms: PlatformStatusItem[] }>("/api/platforms/status"),
    validateUrl: (platform: Platform, url: string) =>
      apiFetch<{
        valid: boolean;
        normalizedUrl?: string;
        reason?: string;
        detectedTitle?: string;
        detectedCinemas?: Array<{ name: string; city?: string }>;
        detectedDates?: string[];
      }>("/api/platforms/validate-url", {
        method: "POST",
        body: JSON.stringify({ platform, url }),
      }),
  },
  monitoring: {
    status: () => apiFetch<MonitoringStatusResponse>("/api/monitoring/status"),
    logs: (params?: { platform?: string; status?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.platform) qs.set("platform", params.platform);
      if (params?.status) qs.set("status", params.status);
      if (params?.limit) qs.set("limit", String(params.limit));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return apiFetch<{ logs: MonitoringLogItem[] }>(`/api/monitoring/logs${suffix}`);
    },
    history: () =>
      apiFetch<{ history: AvailabilityHistoryItem[] }>("/api/monitoring/history"),
    health: () =>
      apiFetch<{
        database: string;
        worker: MonitoringStatusResponse["workerHealth"];
      }>("/api/monitoring/health"),
  },
  notifications: {
    history: () =>
      apiFetch<{ history: unknown[] }>("/api/notifications/history"),
  },
  settings: {
    get: () => apiFetch<{ settings: AppSettingsDto }>("/api/settings"),
    update: (payload: unknown) =>
      apiFetch<{ settings: AppSettingsDto; passwordChanged?: boolean }>(
        "/api/settings",
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        }
      ),
  },
};

export type SupportBadgeLevel = PlatformSupportLevel;
