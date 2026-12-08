import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Pause,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import {
  PLATFORM_BASE_URLS,
  PLATFORM_DISPLAY_NAMES,
} from "@showwatch/shared";
import { api, type TrackerDto } from "@/services/api";
import { StatusBadge } from "@/components/StatusBadge";
import { formatIst, formatTargetDate } from "@/lib/utils";

export function TrackerCard({ tracker }: { tracker: TrackerDto }) {
  const [expanded, setExpanded] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["trackers"] });
    void queryClient.invalidateQueries({ queryKey: ["monitoring"] });
  };

  const pauseMutation = useMutation({
    mutationFn: () => api.trackers.pause(tracker.id),
    onSuccess: invalidateAll,
  });

  const resumeMutation = useMutation({
    mutationFn: () => api.trackers.resume(tracker.id),
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.trackers.delete(tracker.id),
    onSuccess: invalidateAll,
  });

  const isPaused = tracker.status === "PAUSED";
  const isActive = tracker.status === "ACTIVE";
  const openTarget = tracker.platformTargets.find(
    (pt) => pt.lastStatus === "OPEN" && pt.verifiedBookingUrl
  );
  const firstVerifiedUrl =
    openTarget?.verifiedBookingUrl ||
    tracker.platformTargets.find((pt) => pt.verifiedBookingUrl)?.verifiedBookingUrl ||
    (tracker.platforms[0] ? PLATFORM_BASE_URLS[tracker.platforms[0].platform] : null);

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/60 p-5 flex flex-col justify-between gap-4 hover:border-zinc-700/80 transition">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-white">
                {tracker.movieTitle}
              </h3>
              {tracker.language && (
                <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {tracker.language}
                </span>
              )}
              {tracker.format && (
                <span className="text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/20">
                  {tracker.format}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-zinc-500" />
                {tracker.city}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                {formatTargetDate(tracker.targetDate)}
                {tracker.dateRangeEnd &&
                  ` → ${formatTargetDate(tracker.dateRangeEnd)}`}
              </span>
            </div>
          </div>
          <StatusBadge status={isPaused ? "PAUSED" : tracker.currentState} />
        </div>

        {/* Theatres */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Theatres ({tracker.theatres.length})
            </span>
            {tracker.theatres.length > 6 && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="text-[11px] text-emerald-400 hover:text-emerald-300 font-medium"
              >
                {expanded ? "Collapse" : `Show all ${tracker.theatres.length}`}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(expanded ? tracker.theatres : tracker.theatres.slice(0, 6)).map((th) => (
              <span
                key={th.id}
                className="text-xs rounded-md bg-zinc-800/80 border border-zinc-700/60 px-2 py-1 text-zinc-200"
              >
                {th.theatreName}
              </span>
            ))}
            {!expanded && tracker.theatres.length > 6 && (
              <span className="text-xs rounded-md bg-zinc-800/40 border border-zinc-700/40 px-2 py-1 text-zinc-400">
                +{tracker.theatres.length - 6} more
              </span>
            )}
          </div>
        </div>

        {/* Platform Status Matrix */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Platforms
          </div>
          {tracker.platformTargets.length > 8 && !expanded ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {tracker.platforms.map((pf) => {
                const targets = tracker.platformTargets.filter(
                  (pt) => pt.platform === pf.platform
                );
                const openCount = targets.filter((t) => t.lastStatus === "OPEN").length;
                const errorCount = targets.filter((t) => t.lastStatus === "ERROR").length;
                const summaryStatus =
                  openCount > 0
                    ? "OPEN"
                    : targets.some((t) => t.lastStatus === "WAITING")
                    ? "WAITING"
                    : targets[0]?.lastStatus ?? "WAITING";
                return (
                  <div
                    key={pf.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950/60 border border-zinc-800/80 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-200 truncate">
                        {PLATFORM_DISPLAY_NAMES[pf.platform]}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">
                        {openCount > 0
                          ? `${openCount}/${targets.length} open`
                          : errorCount > 0
                          ? `${errorCount}/${targets.length} errors`
                          : `${targets.length} theatres monitored`}
                      </div>
                    </div>
                    <StatusBadge
                      status={summaryStatus}
                      className="text-[10px] px-2 py-0"
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto">
              {tracker.platformTargets.map((pt) => (
                <div
                  key={pt.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950/60 border border-zinc-800/80 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-200 truncate">
                      {PLATFORM_DISPLAY_NAMES[pt.platform]}
                    </div>
                    {tracker.theatres.length > 1 && pt.theatre && (
                      <div className="text-[10px] text-zinc-500 truncate">
                        {pt.theatre.theatreName}
                      </div>
                    )}
                  </div>
                  <StatusBadge status={pt.lastStatus} className="text-[10px] px-2 py-0" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-zinc-400">
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
            <span className="truncate">Last: {formatIst(tracker.lastCheckedAt)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
            <span className="truncate">
              Next: {isActive ? formatIst(tracker.nextCheckAt) : tracker.status}
            </span>
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {isPaused ? (
            <button
              onClick={() => resumeMutation.mutate()}
              disabled={resumeMutation.isPending}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium transition"
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </button>
          ) : isActive ? (
            <button
              onClick={() => pauseMutation.mutate()}
              disabled={pauseMutation.isPending}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          ) : (
            <button
              onClick={() => resumeMutation.mutate()}
              disabled={resumeMutation.isPending}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition"
            >
              <Play className="h-3.5 w-3.5" />
              Reactivate
            </button>
          )}

          <button
            onClick={() => navigate(`/trackers/${tracker.id}/edit`)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>

          <button
            onClick={() => {
              if (window.confirm(`Delete tracker for "${tracker.movieTitle}"?`)) {
                deleteMutation.mutate();
              }
            }}
            disabled={deleteMutation.isPending}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-medium transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {firstVerifiedUrl && (
          <a
            href={firstVerifiedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-medium transition"
          >
            Open Booking
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
    </div>
  );
}
