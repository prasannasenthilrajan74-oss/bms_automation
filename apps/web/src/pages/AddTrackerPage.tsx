import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Link2,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import {
  PLATFORMS,
  PLATFORM_DISPLAY_NAMES,
  getKnownTheatresForCity,
  type Platform,
  type TheatreDirectoryEntry,
} from "@showwatch/shared";
import { api, ApiError } from "@/services/api";
import { SupportBadge } from "@/components/StatusBadge";

interface TheatreDraft {
  theatreName: string;
  theatreLocation: string;
  platformTheatreId?: string | null;
  platformUrls: Partial<Record<Platform, string>>;
}

const COMMON_CITIES = [
  "Chennai",
  "Bengaluru",
  "Mumbai",
  "Delhi-NCR",
  "Hyderabad",
  "Pune",
  "Kolkata",
  "Kochi",
  "Ahmedabad",
];

const COMMON_FORMATS = ["", "2D", "3D", "IMAX", "IMAX 3D", "4DX", "4DX 3D", "ICE"];

export function AddTrackerPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const capabilitiesQuery = useQuery({
    queryKey: ["platforms", "capabilities"],
    queryFn: () => api.platforms.capabilities(),
  });

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.settings.get(),
  });

  const existingQuery = useQuery({
    queryKey: ["tracker", id],
    queryFn: () => api.trackers.get(id!),
    enabled: isEditing,
  });

  const [movieTitle, setMovieTitle] = useState("");
  const [city, setCity] = useState("Chennai");
  const [language, setLanguage] = useState("");
  const [format, setFormat] = useState("");
  const [targetDate, setTargetDate] = useState(() =>
    new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
  );
  const [useDateRange, setUseDateRange] = useState(false);
  const [dateRangeStart, setDateRangeStart] = useState("");
  const [dateRangeEnd, setDateRangeEnd] = useState("");
  const [theatres, setTheatres] = useState<TheatreDraft[]>([
    { theatreName: "", theatreLocation: "", platformUrls: {} },
  ]);
  const [theatreSearch, setTheatreSearch] = useState("");
  const [showAllManualRows, setShowAllManualRows] = useState(false);
  const settingsAppliedRef = useRef(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>([
    "DISTRICT",
    "TICKETNEW",
  ]);
  const [enabled, setEnabled] = useState(true);
  const [checkIntervalSeconds, setCheckIntervalSeconds] = useState(120);
  const [stopAfterTargetDate, setStopAfterTargetDate] = useState(true);
  const [stopAfterFirstAlert, setStopAfterFirstAlert] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [urlPreviewMessage, setUrlPreviewMessage] = useState<string | null>(null);
  const [suggestedCinemas, setSuggestedCinemas] = useState<
    Array<{ name: string; city?: string }>
  >([]);

  useEffect(() => {
    if (!isEditing && settingsQuery.data?.settings && !settingsAppliedRef.current) {
      settingsAppliedRef.current = true;
      const s = settingsQuery.data.settings;
      setCity(s.defaultCity);
      setCheckIntervalSeconds(s.defaultIntervalSeconds);
      setStopAfterTargetDate(s.stopAfterTargetDateDefault);
      setStopAfterFirstAlert(s.stopAfterFirstAlertDefault);
    }
  }, [isEditing, settingsQuery.data]);

  useEffect(() => {
    if (isEditing && existingQuery.data?.tracker) {
      const t = existingQuery.data.tracker;
      setMovieTitle(t.movieTitle);
      setCity(t.city);
      setLanguage(t.language ?? "");
      setFormat(t.format ?? "");
      setTargetDate(t.targetDate.slice(0, 10));
      if (t.dateRangeStart && t.dateRangeEnd) {
        setUseDateRange(true);
        setDateRangeStart(t.dateRangeStart.slice(0, 10));
        setDateRangeEnd(t.dateRangeEnd.slice(0, 10));
      }
      setCheckIntervalSeconds(t.checkIntervalSeconds);
      setStopAfterTargetDate(t.stopAfterTargetDate);
      setStopAfterFirstAlert(t.stopAfterFirstAlert);
      setEnabled(t.status === "ACTIVE");
      setSelectedPlatforms(
        t.platforms.filter((p) => p.enabled).map((p) => p.platform)
      );
      setTheatres(
        t.theatres.map((th) => {
          const urls: Partial<Record<Platform, string>> = {};
          let matchedPlatformTheatreId: string | null = null;
          for (const pt of t.platformTargets) {
            if (pt.theatreId === th.id && pt.verifiedBookingUrl) {
              urls[pt.platform] = pt.verifiedBookingUrl;
            }
            if (pt.theatreId === th.id && pt.platformTheatreId && !matchedPlatformTheatreId) {
              matchedPlatformTheatreId = pt.platformTheatreId;
            }
          }
          return {
            theatreName: th.theatreName,
            theatreLocation: th.theatreLocation ?? "",
            platformTheatreId: matchedPlatformTheatreId,
            platformUrls: urls,
          };
        })
      );
    }
  }, [isEditing, existingQuery.data]);

  const togglePlatform = (p: Platform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const selectAllPlatforms = () => {
    if (selectedPlatforms.length === PLATFORMS.length) {
      setSelectedPlatforms(["DISTRICT", "TICKETNEW"]);
    } else {
      setSelectedPlatforms([...PLATFORMS]);
    }
  };

  const handleInspectUrl = async (platform: Platform, url: string) => {
    setUrlPreviewMessage(null);
    setSuggestedCinemas([]);
    try {
      const res = await api.platforms.validateUrl(platform, url);
      const parts: string[] = ["URL verified."];
      if (res.detectedTitle) {
        parts.push(`Movie: "${res.detectedTitle}".`);
        if (!movieTitle.trim()) setMovieTitle(res.detectedTitle);
      }
      if (res.detectedDates?.length) {
        parts.push(`Open dates: ${res.detectedDates.join(", ")}.`);
      }
      if (res.reason) parts.push(res.reason);
      setUrlPreviewMessage(parts.join(" "));
      if (res.detectedCinemas?.length) {
        setSuggestedCinemas(res.detectedCinemas);
      }
    } catch (err) {
      setUrlPreviewMessage(
        err instanceof ApiError ? err.message : "URL validation failed"
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedPlatforms.length === 0) {
      setError("Select at least one ticketing platform.");
      return;
    }

    const cleanedTheatres = theatres
      .map((t) => ({
        theatreName: t.theatreName.trim(),
        theatreLocation: t.theatreLocation.trim() || null,
        city: city.trim(),
        platformTheatreId: t.platformTheatreId || null,
        platformUrls: Object.fromEntries(
          Object.entries(t.platformUrls).filter(
            ([, v]) => typeof v === "string" && v.trim().length > 0
          )
        ),
      }))
      .filter((t) => t.theatreName.length > 0);

    if (cleanedTheatres.length === 0) {
      setError("Add at least one theatre name.");
      return;
    }

    const payload = {
      movieTitle: movieTitle.trim(),
      city: city.trim(),
      language: language.trim() || null,
      format: format.trim() || null,
      targetDate,
      dateRangeStart: useDateRange && dateRangeStart ? dateRangeStart : null,
      dateRangeEnd: useDateRange && dateRangeEnd ? dateRangeEnd : null,
      theatres: cleanedTheatres,
      platforms: selectedPlatforms,
      enabled,
      checkIntervalSeconds,
      stopAfterTargetDate,
      stopAfterFirstAlert,
    };

    setSubmitting(true);
    try {
      if (isEditing && id) {
        await api.trackers.update(id, payload);
      } else {
        await api.trackers.create(payload);
      }
      await queryClient.invalidateQueries({ queryKey: ["trackers"] });
      await queryClient.invalidateQueries({ queryKey: ["monitoring"] });
      navigate("/trackers");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save tracker");
    } finally {
      setSubmitting(false);
    }
  };

  const capabilities = capabilitiesQuery.data?.capabilities ?? [];
  const knownTheatres = getKnownTheatresForCity(city);
  const filteredDirectory = knownTheatres.filter((entry) => {
    if (!theatreSearch.trim()) return true;
    const q = theatreSearch.toLowerCase();
    return (
      entry.theatreName.toLowerCase().includes(q) ||
      entry.theatreLocation.toLowerCase().includes(q) ||
      entry.chain.toLowerCase().includes(q)
    );
  });

  const isDirectorySelected = (entry: TheatreDirectoryEntry) =>
    theatres.some(
      (t) =>
        t.platformTheatreId === entry.id ||
        (t.theatreName.trim().toLowerCase() === entry.theatreName.toLowerCase() &&
          t.theatreLocation.trim().toLowerCase() === entry.theatreLocation.toLowerCase())
    );

  const toggleDirectoryTheatre = (entry: TheatreDirectoryEntry) => {
    setTheatres((prev) => {
      const exists = prev.some(
        (t) =>
          t.platformTheatreId === entry.id ||
          (t.theatreName.trim().toLowerCase() === entry.theatreName.toLowerCase() &&
            t.theatreLocation.trim().toLowerCase() === entry.theatreLocation.toLowerCase())
      );
      if (exists) {
        const remaining = prev.filter(
          (t) =>
            t.platformTheatreId !== entry.id &&
            !(
              t.theatreName.trim().toLowerCase() === entry.theatreName.toLowerCase() &&
              t.theatreLocation.trim().toLowerCase() === entry.theatreLocation.toLowerCase()
            )
        );
        return remaining.length > 0
          ? remaining
          : [{ theatreName: "", theatreLocation: "", platformUrls: {} }];
      }
      const nonEmpty = prev.filter((t) => t.theatreName.trim().length > 0);
      return [
        ...nonEmpty,
        {
          theatreName: entry.theatreName,
          theatreLocation: entry.theatreLocation,
          platformTheatreId: entry.id,
          platformUrls: {},
        },
      ];
    });
  };

  const applyDirectoryPreset = (entries: TheatreDirectoryEntry[]) => {
    setTheatres((prev) => {
      const directoryIds = new Set(knownTheatres.map((k) => k.id));
      const customOnly = prev.filter(
        (t) =>
          t.theatreName.trim().length > 0 &&
          (!t.platformTheatreId || !directoryIds.has(t.platformTheatreId)) &&
          !knownTheatres.some(
            (k) =>
              k.theatreName.toLowerCase() === t.theatreName.trim().toLowerCase() &&
              k.theatreLocation.toLowerCase() === t.theatreLocation.trim().toLowerCase()
          )
      );
      const presetRows: TheatreDraft[] = entries.map((e) => ({
        theatreName: e.theatreName,
        theatreLocation: e.theatreLocation,
        platformTheatreId: e.id,
        platformUrls: {},
      }));
      const merged = [...presetRows, ...customOnly];
      return merged.length > 0
        ? merged
        : [{ theatreName: "", theatreLocation: "", platformUrls: {} }];
    });
  };

  const selectedCount = theatres.filter((t) => t.theatreName.trim().length > 0).length;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          {isEditing ? "Edit Movie Tracker" : "Add Movie Tracker"}
        </h1>
        <p className="text-sm text-zinc-400 mt-0.5">
          Configure exact movie, theatre, date, and platform matching before
          activating monitoring.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-start gap-2.5 text-sm text-rose-300">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {urlPreviewMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2 text-xs text-emerald-200">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{urlPreviewMessage}</span>
          </div>
          {suggestedCinemas.length > 0 && (
            <div className="pt-1">
              <div className="text-emerald-300 font-medium mb-1.5">
                Click a discovered cinema to fill Theatre #1:
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {suggestedCinemas.map((c, idx) => (
                  <button
                    type="button"
                    key={idx}
                    onClick={() => {
                      setTheatres((prev) =>
                        prev.map((item, i) =>
                          i === 0 ? { ...item, theatreName: c.name } : item
                        )
                      );
                    }}
                    className="px-2 py-1 rounded bg-zinc-900 border border-emerald-500/30 hover:bg-emerald-500/20 text-zinc-200 transition"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Movie Details */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Movie Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Movie Title *
              </label>
              <input
                type="text"
                required
                value={movieTitle}
                onChange={(e) => setMovieTitle(e.target.value)}
                placeholder="e.g. Avengers: Doomsday"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">City *</label>
              <input
                type="text"
                required
                list="common-cities"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Chennai"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
              <datalist id="common-cities">
                {COMMON_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {["Chennai", "Bengaluru", "Mumbai", "Hyderabad"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCity(preset)}
                    className={`px-2 py-0.5 rounded text-[11px] border transition ${
                      city.trim().toLowerCase() === preset.toLowerCase()
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Target Booking Date *
              </label>
              <input
                type="date"
                required
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Language (optional)
              </label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="English, Hindi, Kannada..."
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Format (optional)
              </label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              >
                {COMMON_FORMATS.map((f) => (
                  <option key={f || "any"} value={f}>
                    {f || "Any Format"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={useDateRange}
              onChange={(e) => setUseDateRange(e.target.checked)}
              className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
            />
            Monitor a date range instead of a single day
          </label>

          {useDateRange && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Range Start</label>
                <input
                  type="date"
                  value={dateRangeStart}
                  onChange={(e) => setDateRangeStart(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">Range End</label>
                <input
                  type="date"
                  value={dateRangeEnd}
                  onChange={(e) => setDateRangeEnd(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
          )}
        </section>

        {/* Platforms */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Ticketing Platforms
            </h2>
            <button
              type="button"
              onClick={selectAllPlatforms}
              className="text-xs text-emerald-400 hover:text-emerald-300 font-medium"
            >
              {selectedPlatforms.length === PLATFORMS.length
                ? "Select Supported Only"
                : "Select All Platforms"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PLATFORMS.map((p) => {
              const cap = capabilities.find((c) => c.platform === p);
              const checked = selectedPlatforms.includes(p);
              return (
                <label
                  key={p}
                  className={`flex flex-col gap-1.5 rounded-xl border p-3.5 cursor-pointer transition ${
                    checked
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePlatform(p)}
                        className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
                      />
                      <span className="text-sm font-medium text-white">
                        {PLATFORM_DISPLAY_NAMES[p]}
                      </span>
                    </div>
                    {cap && <SupportBadge level={cap.supportLevel} />}
                  </div>
                  {cap && (
                    <p className="text-[11px] text-zinc-400 leading-relaxed pl-6">
                      {cap.summary}
                    </p>
                  )}
                </label>
              );
            })}
          </div>
        </section>

        {/* Theatres */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Target Theatres ({selectedCount} selected)
              </h2>
              <p className="text-xs text-zinc-400">
                Select verified {city || "city"} theatres below or add custom
                cinemas manually.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAllManualRows(true);
                setTheatres((prev) => [
                  ...prev,
                  { theatreName: "", theatreLocation: "", platformUrls: {} },
                ]);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-200 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Custom Theatre
            </button>
          </div>

          {knownTheatres.length === 0 && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-zinc-400">
              <span>
                No built-in theatre directory for &ldquo;{city || "this city"}&rdquo;. You can enter theatres manually below or switch to Chennai.
              </span>
              <button
                type="button"
                onClick={() => setCity("Chennai")}
                className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-medium shrink-0"
              >
                Load Chennai (54)
              </button>
            </div>
          )}

          {knownTheatres.length > 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-zinc-950/70 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Building2 className="h-4 w-4" />
                  Verified {city} Theatre Directory ({knownTheatres.length} theatres)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDirectoryPreset(knownTheatres)}
                    className="px-2.5 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium transition"
                  >
                    Select All ({knownTheatres.length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyDirectoryPreset(
                        knownTheatres.filter((k) => k.category === "multiplex")
                      )
                    }
                    className="px-2.5 py-1 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 text-[11px] font-medium transition"
                  >
                    Multiplexes Only (
                    {knownTheatres.filter((k) => k.category === "multiplex").length})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTheatres([
                        { theatreName: "", theatreLocation: "", platformUrls: {} },
                      ])
                    }
                    className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-medium transition"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={theatreSearch}
                  onChange={(e) => setTheatreSearch(e.target.value)}
                  placeholder="Search Chennai theatres (e.g. Sathyam, PVR, INOX, AGS, Vettri, Velachery, OMR)..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {filteredDirectory.map((entry) => {
                  const checked = isDirectorySelected(entry);
                  return (
                    <label
                      key={entry.id}
                      className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs cursor-pointer transition ${
                        checked
                          ? "border-emerald-500/40 bg-emerald-500/10 text-white"
                          : "border-zinc-800/80 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDirectoryTheatre(entry)}
                        className="mt-0.5 rounded border-zinc-600 bg-zinc-950 text-emerald-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium truncate">{entry.theatreName}</div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {entry.theatreLocation} • {entry.chain}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {theatres.length > 5 && !showAllManualRows ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">
                  {selectedCount} theatres queued for monitoring
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllManualRows(true)}
                  className="text-emerald-400 hover:text-emerald-300 font-medium"
                >
                  Expand Individual Rows / Add Manual URLs
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {theatres
                  .filter((t) => t.theatreName.trim())
                  .map((t, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
                    >
                      {t.theatreName}
                      {t.theatreLocation ? ` (${t.theatreLocation})` : ""}
                    </span>
                  ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {theatres.length > 5 && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowAllManualRows(false)}
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    Collapse Theatre Rows
                  </button>
                </div>
              )}
              {theatres.map((theatre, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-400">
                      Theatre #{idx + 1}
                    </span>
                    {theatres.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setTheatres((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-rose-400 hover:text-rose-300 text-xs inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={theatre.theatreName}
                      onChange={(e) =>
                        setTheatres((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, theatreName: e.target.value } : item
                          )
                        )
                      }
                      placeholder="e.g. PVR Sathyam"
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                    <input
                      type="text"
                      value={theatre.theatreLocation}
                      onChange={(e) =>
                        setTheatres((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, theatreLocation: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder="Location / Area (optional, e.g. Royapettah)"
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    <div className="text-[11px] font-medium text-zinc-400 flex items-center gap-1">
                      <Link2 className="h-3 w-3" />
                      Optional Direct Platform URLs (recommended if movie slug is
                      non-standard)
                    </div>
                    {(["DISTRICT", "TICKETNEW"] as Platform[])
                      .filter((p) => selectedPlatforms.includes(p))
                      .map((p) => {
                        const val = theatre.platformUrls[p] ?? "";
                        return (
                          <div key={p} className="flex gap-2">
                            <input
                              type="url"
                              value={val}
                              onChange={(e) =>
                                setTheatres((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          platformUrls: {
                                            ...item.platformUrls,
                                            [p]: e.target.value,
                                          },
                                        }
                                      : item
                                  )
                                )
                              }
                              placeholder={`https://... (${PLATFORM_DISPLAY_NAMES[p]} movie page URL)`}
                              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                            {val.trim() && (
                              <button
                                type="button"
                                onClick={() => handleInspectUrl(p, val.trim())}
                                className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-medium shrink-0"
                              >
                                Validate URL
                              </button>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Monitoring Settings */}
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">
            Monitoring Settings
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Check Interval (seconds, min 60)
              </label>
              <input
                type="number"
                min={60}
                max={86400}
                value={checkIntervalSeconds}
                onChange={(e) =>
                  setCheckIntervalSeconds(Number(e.target.value) || 120)
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
              <p className="text-[11px] text-zinc-500">
                Default: 120 seconds (2 minutes). Automatically backs off if
                rate-limited.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-zinc-300">
            {!isEditing && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
                />
                Enable monitoring immediately after saving
              </label>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopAfterTargetDate}
                onChange={(e) => setStopAfterTargetDate(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
              />
              Automatically stop monitoring after target date passes (IST)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopAfterFirstAlert}
                onChange={(e) => setStopAfterFirstAlert(e.target.checked)}
                className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
              />
              Stop monitoring automatically after the first successful opening
              alert
            </label>
          </div>
        </section>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="px-4 py-2.5 rounded-lg border border-zinc-700 text-sm text-zinc-300 hover:bg-zinc-800 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm transition"
          >
            <Save className="h-4 w-4" />
            {submitting
              ? "Saving..."
              : isEditing
              ? "Save Changes"
              : "Create Tracker"}
          </button>
        </div>
      </form>
    </div>
  );
}
