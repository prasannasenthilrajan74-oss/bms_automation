import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PLATFORMS, PLATFORM_DISPLAY_NAMES } from "@showwatch/shared";
import { api } from "@/services/api";
import { StatusBadge } from "@/components/StatusBadge";
import { formatIst } from "@/lib/utils";

export function LogsPage() {
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");

  const logsQuery = useQuery({
    queryKey: ["monitoring", "logs", platform, status],
    queryFn: () =>
      api.monitoring.logs({
        platform: platform || undefined,
        status: status || undefined,
        limit: 100,
      }),
    refetchInterval: 20_000,
  });

  const logs = logsQuery.data?.logs ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Monitoring Logs
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Recent platform availability checks, response latencies, and errors
          </p>
        </div>

        <div className="flex gap-2">
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
          >
            <option value="">All Platforms</option>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_DISPLAY_NAMES[p]}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
          >
            <option value="">All Statuses</option>
            {["WAITING", "OPEN", "ERROR", "UNKNOWN", "UNSUPPORTED"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 text-zinc-400 bg-zinc-950/60">
            <tr>
              <th className="py-3 px-4 font-medium">Checked At (IST)</th>
              <th className="py-3 px-4 font-medium">Movie</th>
              <th className="py-3 px-4 font-medium">Theatre</th>
              <th className="py-3 px-4 font-medium">Platform</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Latency</th>
              <th className="py-3 px-4 font-medium">Evidence / Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-zinc-500">
                  {logsQuery.isLoading
                    ? "Loading logs..."
                    : "No monitoring logs recorded yet."}
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-zinc-900/80">
                  <td className="py-3 px-4 whitespace-nowrap text-zinc-300">
                    {formatIst(log.checkedAt)}
                  </td>
                  <td className="py-3 px-4 font-medium text-white">
                    {log.tracker.movieTitle}
                  </td>
                  <td className="py-3 px-4 text-zinc-300">
                    {log.theatre.theatreName}
                  </td>
                  <td className="py-3 px-4 text-zinc-300">
                    {PLATFORM_DISPLAY_NAMES[log.platform]}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge status={log.status} className="text-[10px]" />
                  </td>
                  <td className="py-3 px-4 text-zinc-400">
                    {log.responseTimeMs} ms
                  </td>
                  <td className="py-3 px-4 max-w-xs truncate text-zinc-400">
                    {log.errorMessage ? (
                      <span className="text-rose-300" title={log.errorMessage}>
                        {log.errorMessage}
                      </span>
                    ) : (
                      log.evidenceReference || "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
