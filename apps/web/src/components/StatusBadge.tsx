import type { MonitoringStatus, PlatformSupportLevel } from "@showwatch/shared";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  OPEN: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  ACTIVE: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  WAITING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  UNKNOWN: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  ERROR: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  PAUSED: "bg-slate-500/15 text-slate-400 border-slate-500/30",
  UNSUPPORTED: "bg-zinc-800 text-zinc-400 border-zinc-700",
  COMPLETED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  EXPIRED: "bg-zinc-800 text-zinc-400 border-zinc-700",
  SENT: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  PENDING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  FAILED: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  SKIPPED: "bg-zinc-800 text-zinc-400 border-zinc-700",
};

export function StatusBadge({
  status,
  className,
}: {
  status: MonitoringStatus | string;
  className?: string;
}) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.UNKNOWN;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        style,
        className
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          status === "OPEN" || status === "SENT"
            ? "bg-emerald-400"
            : status === "WAITING" || status === "PENDING"
            ? "bg-amber-400"
            : status === "ERROR" || status === "FAILED"
            ? "bg-rose-400"
            : "bg-zinc-400"
        )}
      />
      {status}
    </span>
  );
}

export function SupportBadge({ level }: { level: PlatformSupportLevel }) {
  const styles: Record<PlatformSupportLevel, string> = {
    SUPPORTED: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
    NEEDS_CONFIGURATION: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    UNSUPPORTED: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
        styles[level]
      )}
    >
      {level.replace("_", " ")}
    </span>
  );
}
