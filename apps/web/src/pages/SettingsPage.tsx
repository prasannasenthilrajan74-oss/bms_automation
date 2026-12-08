import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Mail, Save, AlertCircle } from "lucide-react";
import { api, ApiError } from "@/services/api";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.settings.get(),
  });

  const [alertEmail, setAlertEmail] = useState("");
  const [defaultCity, setDefaultCity] = useState("Bengaluru");
  const [defaultIntervalSeconds, setDefaultIntervalSeconds] = useState(120);
  const [emailNotificationsEnabled, setEmailNotificationsEnabled] =
    useState(true);
  const [stopAfterFirstAlertDefault, setStopAfterFirstAlertDefault] =
    useState(false);
  const [stopAfterTargetDateDefault, setStopAfterTargetDateDefault] =
    useState(true);
  const [logRetentionDays, setLogRetentionDays] = useState(14);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const s = settingsQuery.data?.settings;
    if (s) {
      setAlertEmail(s.alertEmail);
      setDefaultCity(s.defaultCity);
      setDefaultIntervalSeconds(s.defaultIntervalSeconds);
      setEmailNotificationsEnabled(s.emailNotificationsEnabled);
      setStopAfterFirstAlertDefault(s.stopAfterFirstAlertDefault);
      setStopAfterTargetDateDefault(s.stopAfterTargetDateDefault);
      setLogRetentionDays(s.logRetentionDays);
    }
  }, [settingsQuery.data]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);

    try {
      const payload: Record<string, unknown> = {
        alertEmail: alertEmail.trim(),
        defaultCity: defaultCity.trim(),
        defaultIntervalSeconds,
        emailNotificationsEnabled,
        stopAfterFirstAlertDefault,
        stopAfterTargetDateDefault,
        logRetentionDays,
      };
      if (newPassword.trim()) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }

      const res = await api.settings.update(payload);
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      setCurrentPassword("");
      setNewPassword("");
      setSavedMsg(
        res.passwordChanged
          ? "Settings and owner password updated."
          : "Settings saved."
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Failed to save settings"
      );
    } finally {
      setSaving(false);
    }
  };

  const s = settingsQuery.data?.settings;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Settings
        </h1>
        <p className="text-sm text-zinc-400 mt-0.5">
          Manage your Gmail alert target, monitoring defaults, and owner
          password
        </p>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 flex items-center gap-2 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Provider Read-Only Status */}
      {s && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-zinc-300">
            <Mail className="h-4 w-4 text-zinc-400" />
            <span>Resend Email Service Status</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-md border ${
                s.resendConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              API Key: {s.resendConfigured ? "Configured" : "Not Set"}
            </span>
            <span
              className={`px-2.5 py-1 rounded-md border ${
                s.emailFromConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              Sender Domain: {s.emailFromConfigured ? "Configured" : "Not Set"}
            </span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">
            Email Notifications & Monitoring Defaults
          </h2>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-300">
              Personal Notification Gmail Address
            </label>
            <input
              type="email"
              required
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Default City
              </label>
              <input
                type="text"
                required
                value={defaultCity}
                onChange={(e) => setDefaultCity(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Default Interval (sec)
              </label>
              <input
                type="number"
                min={60}
                max={86400}
                value={defaultIntervalSeconds}
                onChange={(e) =>
                  setDefaultIntervalSeconds(Number(e.target.value) || 120)
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Log Retention (days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={logRetentionDays}
                onChange={(e) =>
                  setLogRetentionDays(Number(e.target.value) || 14)
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-zinc-300 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotificationsEnabled}
                onChange={(e) =>
                  setEmailNotificationsEnabled(e.target.checked)
                }
                className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
              />
              Enable email notifications for new booking openings
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopAfterTargetDateDefault}
                onChange={(e) =>
                  setStopAfterTargetDateDefault(e.target.checked)
                }
                className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
              />
              Default: stop monitoring after target date
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopAfterFirstAlertDefault}
                onChange={(e) =>
                  setStopAfterFirstAlertDefault(e.target.checked)
                }
                className="rounded border-zinc-600 bg-zinc-950 text-emerald-500"
              />
              Default: stop monitoring after first opening alert
            </label>
          </div>
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-zinc-400" />
            Change Owner Password (Optional)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Current Password</label>
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">
                New Password (min 10 chars)
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm transition"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
