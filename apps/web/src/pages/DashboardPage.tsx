import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  Bell,
  Clock,
  ExternalLink,
  Film,
  MapPin,
  PauseCircle,
  Plus,
  Server,
  TicketCheck,
} from "lucide-react";
import { PLATFORM_DISPLAY_NAMES } from "@showwatch/shared";
import { api } from "@/services/api";
import { TrackerCard } from "@/components/TrackerCard";
import { StatusBadge, SupportBadge } from "@/components/StatusBadge";
import { formatIst } from "@/lib/utils";

export function DashboardPage() {
  const statusQuery = useQuery({
    queryKey: ["monitoring", "status"],
    queryFn: () => api.monitoring.status(),
    refetchInterval: 20_000,
  });

  const trackersQuery = useQuery({
    queryKey: ["trackers"],
    queryFn: () => api.trackers.list(),
    refetchInterval: 20_000,
  });

  const platformsQuery = useQuery({
    queryKey: ["platforms", "status"],
    queryFn: () => api.platforms.status(),
    refetchInterval: 30_000,
  });

  const statusData = statusQuery.data;
  const trackers = trackersQuery.data?.trackers ?? [];
  const activeTrackers = trackers.filter((t) => t.status === "ACTIVE");
  const platforms = platformsQuery.data?.platforms ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            24/7 private ticket availability monitor (Asia/Kolkata)
          </p>
        </div>
        <Link
          to="/trackers/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm px-4 py-2.5 transition"
        >
          <Plus className="h-4 w-4" />
          Add Movie Tracker
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <KpiCard
          title="Active Trackers"
          value={String(statusData?.summary.activeTrackers ?? 0)}
          subtitle={`${statusData?.summary.pausedTrackers ?? 0} paused`}
          icon={Film}
          accent="text-indigo-400"
        />
        <KpiCard
          title="Open Bookings"
          value={String(statusData?.summary.openBookings ?? 0)}
          subtitle="Confirmed available"
          icon={TicketCheck}
          accent="text-emerald-400"
        />
        <KpiCard
          title="Movies & Theatres"
          value={`${statusData?.summary.moviesMonitored ?? 0} / ${
            statusData?.summary.theatresMonitored ?? 0
          }`}
          subtitle="Monitored movies / venues"
          icon={MapPin}
          accent="text-amber-400"
        />
        <KpiCard
          title="Last / Next Check"
          value={
            statusData?.summary.lastSuccessfulCheck
              ? formatIst(statusData.summary.lastSuccessfulCheck).replace(" IST", "")
              : "Pending"
          }
          subtitle={
            statusData?.summary.nextScheduledCheck
              ? `Next: ${formatIst(statusData.summary.nextScheduledCheck)}`
              : "No active schedule"
          }
          icon={Clock}
          accent="text-sky-400"
          compactValue
        />
        <KpiCard
          title="Worker Health"
          value={
            statusData?.workerHealth.healthy
              ? statusData.workerHealth.status === "CRON_IDLE"
                ? "Scheduled"
                : "Healthy"
              : statusData?.workerHealth.status ?? "Offline"
          }
          subtitle={
            statusData?.workerHealth.lastHeartbeatAt
              ? `Last run ${statusData.workerHealth.heartbeatAgeSeconds ?? 0}s ago`
              : "Awaiting first worker run"
          }
          icon={Activity}
          accent={
            statusData?.workerHealth.healthy
              ? "text-emerald-400"
              : "text-rose-400"
          }
        />
      </div>

      {/* Platform Availability & Capabilities */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Server className="h-4 w-4 text-zinc-400" />
            Platform Availability & Integration Status
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {platforms.map((p) => (
            <div
              key={p.platform}
              className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-white">
                  {p.displayName}
                </span>
                <SupportBadge level={p.supportLevel} />
              </div>
              <p className="text-xs text-zinc-400 line-clamp-2">{p.method}</p>
              <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70 text-xs">
                <span className="text-zinc-500">
                  Targets: {p.targetCount} ({p.openCount} open)
                </span>
                {p.lastStatus ? (
                  <StatusBadge status={p.lastStatus} className="text-[10px] px-2 py-0" />
                ) : (
                  <span className="text-zinc-500">No checks yet</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Active Trackers */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            Active Trackers ({activeTrackers.length})
          </h2>
          <Link
            to="/trackers"
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium"
          >
            View all trackers →
          </Link>
        </div>

        {trackersQuery.isLoading ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-8 text-center text-sm text-zinc-400">
            Loading trackers...
          </div>
        ) : trackers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center space-y-3">
            <PauseCircle className="h-8 w-8 text-zinc-600 mx-auto" />
            <div className="text-sm font-medium text-zinc-300">
              No movie trackers yet
            </div>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Add your first movie, theatre, and target date to begin 24/7
              monitoring with instant Gmail alerts via Resend.
            </p>
            <Link
              to="/trackers/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs px-4 py-2 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Tracker
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {trackers.slice(0, 6).map((tracker) => (
              <TrackerCard key={tracker.id} tracker={tracker} />
            ))}
          </div>
        )}
      </section>

      {/* Recent Openings & Email Delivery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-400" />
            Recent Booking Openings & Email Delivery
          </h2>
          <Link
            to="/history"
            className="text-xs text-emerald-400 hover:text-emerald-300 font-medium"
          >
            Full history →
          </Link>
        </div>

        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 overflow-hidden">
          {!statusData?.recentEvents?.length ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No booking openings detected yet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {statusData.recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-sm text-white">
                      {ev.tracker.movieTitle} — {ev.theatre.theatreName}
                    </div>
                    <div className="text-zinc-400">
                      {PLATFORM_DISPLAY_NAMES[ev.platform]} • {ev.tracker.city} •
                      Detected {formatIst(ev.detectedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge
                      status={ev.notification?.deliveryStatus ?? ev.processingState}
                    />
                    <a
                      href={ev.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200 font-medium"
                    >
                      Book <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent,
  compactValue,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: typeof Film;
  accent: string;
  compactValue?: boolean;
}) {
  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-4 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-400">{title}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div
        className={`font-bold text-white ${
          compactValue ? "text-sm leading-snug" : "text-2xl"
        }`}
      >
        {value}
      </div>
      <div className="text-[11px] text-zinc-500 truncate">{subtitle}</div>
    </div>
  );
}
