import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Film,
  PlusCircle,
  History,
  ScrollText,
  Settings,
  LogOut,
  Menu,
  X,
  Activity,
  Ticket,
} from "lucide-react";
import { api } from "@/services/api";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/trackers", label: "My Trackers", icon: Film },
  { to: "/trackers/new", label: "Add Tracker", icon: PlusCircle },
  { to: "/history", label: "Availability History", icon: History },
  { to: "/logs", label: "Monitoring Logs", icon: ScrollText },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { owner, logout } = useAuth();
  const navigate = useNavigate();

  const healthQuery = useQuery({
    queryKey: ["monitoring", "health"],
    queryFn: () => api.monitoring.health(),
    refetchInterval: 30_000,
  });

  const workerHealthy = healthQuery.data?.worker.healthy ?? false;

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-zinc-800/80 bg-zinc-900/40">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-zinc-800/80">
          <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Ticket className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <div className="font-semibold tracking-tight text-white">ShowWatch</div>
            <div className="text-[11px] text-zinc-400">Private Ticket Monitor</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition",
                    isActive
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/60 border border-transparent"
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-800/80 space-y-3">
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5" />
                Worker
              </span>
              <span
                className={cn(
                  "font-semibold",
                  workerHealthy ? "text-emerald-400" : "text-amber-400"
                )}
              >
                {workerHealthy
                  ? healthQuery.data?.worker.status === "CRON_IDLE"
                    ? "SCHEDULED"
                    : "ONLINE"
                  : healthQuery.data?.worker.status ?? "OFFLINE"}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-zinc-400 px-1">
            <span className="truncate">{owner?.email}</span>
            <button
              onClick={handleLogout}
              title="Log out"
              className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-rose-300 transition"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 px-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/60">
          <div className="flex items-center gap-2.5">
            <Ticket className="h-5 w-5 text-emerald-400" />
            <span className="font-semibold text-white">ShowWatch</span>
          </div>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 rounded-lg text-zinc-300 hover:bg-zinc-800"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileOpen && (
          <div className="lg:hidden border-b border-zinc-800 bg-zinc-900 p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/"}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium",
                      isActive
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "text-zinc-400 hover:text-zinc-100"
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-rose-300 hover:bg-zinc-800"
            >
              <LogOut className="h-4 w-4" />
              Log out
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
