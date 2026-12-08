import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Mail, TicketCheck } from "lucide-react";
import { PLATFORM_DISPLAY_NAMES } from "@showwatch/shared";
import { api } from "@/services/api";
import { StatusBadge } from "@/components/StatusBadge";
import { formatIst, formatTargetDate } from "@/lib/utils";

export function HistoryPage() {
  const historyQuery = useQuery({
    queryKey: ["monitoring", "history"],
    queryFn: () => api.monitoring.history(),
    refetchInterval: 20_000,
  });

  const history = historyQuery.data?.history ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Availability History
        </h1>
        <p className="text-sm text-zinc-400 mt-0.5">
          Timeline of confirmed booking openings and Gmail notification delivery
        </p>
      </div>

      {historyQuery.isLoading ? (
        <div className="text-sm text-zinc-400 py-8 text-center">
          Loading availability history...
        </div>
      ) : history.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center space-y-2">
          <TicketCheck className="h-8 w-8 text-zinc-600 mx-auto" />
          <div className="text-sm text-zinc-300 font-medium">
            No booking openings detected yet
          </div>
          <p className="text-xs text-zinc-500">
            Detected openings and email delivery receipts will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-base text-white">
                    {item.tracker.movieTitle}
                  </span>
                  <StatusBadge status={item.newStatus} />
                  <span className="text-xs text-zinc-400">
                    {PLATFORM_DISPLAY_NAMES[item.platform]}
                  </span>
                </div>
                <div className="text-sm text-zinc-300">
                  {item.theatre.theatreName} • {item.tracker.city} • Show Date{" "}
                  {formatTargetDate(item.targetDate)}
                </div>
                <div className="text-xs text-zinc-500">
                  Detected at {formatIst(item.detectedAt)}
                </div>
                {item.notification && (
                  <div className="pt-1 flex items-center gap-2 text-xs text-zinc-400 flex-wrap">
                    <Mail className="h-3.5 w-3.5 text-zinc-500" />
                    <span>To {item.notification.recipientEmail}</span>
                    <StatusBadge
                      status={item.notification.deliveryStatus}
                      className="text-[10px] px-2 py-0"
                    />
                    {item.notification.providerMessageId && (
                      <span className="text-zinc-500 font-mono text-[11px]">
                        ID: {item.notification.providerMessageId}
                      </span>
                    )}
                    {item.notification.lastError && (
                      <span className="text-rose-400">
                        ({item.notification.lastError})
                      </span>
                    )}
                  </div>
                )}
              </div>

              <a
                href={item.bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs px-4 py-2.5 transition shrink-0"
              >
                Book Tickets
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
