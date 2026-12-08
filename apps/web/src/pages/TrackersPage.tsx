import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { api } from "@/services/api";
import { TrackerCard } from "@/components/TrackerCard";

export function TrackersPage() {
  const [filter, setFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  const trackersQuery = useQuery({
    queryKey: ["trackers"],
    queryFn: () => api.trackers.list(),
    refetchInterval: 20_000,
  });

  const trackers = trackersQuery.data?.trackers ?? [];
  const filtered = trackers.filter((t) => {
    if (filter !== "ALL" && t.status !== filter && t.currentState !== filter) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchMovie = t.movieTitle.toLowerCase().includes(q);
      const matchCity = t.city.toLowerCase().includes(q);
      const matchTheatre = t.theatres.some((th) =>
        th.theatreName.toLowerCase().includes(q)
      );
      return matchMovie || matchCity || matchTheatre;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            My Trackers
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Manage your monitored movies, theatres, and schedules
          </p>
        </div>
        <Link
          to="/trackers/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm px-4 py-2.5 transition"
        >
          <Plus className="h-4 w-4" />
          Add Tracker
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "ACTIVE", "PAUSED", "OPEN", "COMPLETED", "EXPIRED"].map(
            (tab) => (
              <button
                key={tab}
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  filter === tab
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200"
                }`}
              >
                {tab}
              </button>
            )
          )}
        </div>

        <div className="relative sm:w-72">
          <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by movie, theatre, city..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {trackersQuery.isLoading ? (
        <div className="text-sm text-zinc-400 py-8 text-center">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-10 text-center text-sm text-zinc-400">
          No trackers match the selected filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((t) => (
            <TrackerCard key={t.id} tracker={t} />
          ))}
        </div>
      )}
    </div>
  );
}
