import React, { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, LogOut, Moon, Save, ShieldCheck, Sun } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { CITIES, INTERESTS, type GenAIStatus } from "../types";

export function SettingsPage() {
  const { user, setUser, logout, openAuthModal } = useAuth();
  const { theme, setTheme } = useTheme();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [city, setCity] = useState(user?.default_city || "Pune");
  const [budget, setBudget] = useState(user?.default_budget_inr || 1000);
  const [groupSize, setGroupSize] = useState(user?.default_group_size || 4);
  const [duration, setDuration] = useState(user?.default_duration_hours || 5);
  const [pace, setPace] = useState<"relaxed" | "balanced" | "packed">(user?.preferred_pace || "balanced");
  const [interests, setInterests] = useState<string[]>(user?.preferred_interests || ["heritage", "food", "nature"]);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<GenAIStatus | null>(null);

  useEffect(() => {
    api.genaiStatus().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setCity(user.default_city);
      setBudget(user.default_budget_inr);
      setGroupSize(user.default_group_size);
      setDuration(user.default_duration_hours);
      setPace(user.preferred_pace);
      setInterests(user.preferred_interests || []);
    }
  }, [user]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (!user) {
      openAuthModal("login");
      return;
    }
    try {
      const updated = await api.updatePreferences({
        full_name: fullName,
        default_city: city,
        default_budget_inr: Number(budget),
        default_group_size: Number(groupSize),
        default_duration_hours: Number(duration),
        preferred_pace: pace,
        preferred_interests: interests,
        theme,
      });
      setUser(updated);
      setMsg("Preferences saved to database (used by the agent's get_user_preferences tool).");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed to save preferences");
    }
  };

  const handleChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const r = await api.changePassword(currentPw, newPw);
      setMsg(r.message);
      setCurrentPw("");
      setNewPw("");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Password change failed");
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">Settings</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold">Profile, Theme &amp; AI Configuration</h1>
      </div>

      {msg && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-300 text-xs">
          {err}
        </div>
      )}

      {/* Appearance */}
      <div className="surface-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-base">Appearance Theme</h2>
          <p className="text-xs text-[var(--text-muted)]">Choose serene light mode or low-glare dark mode.</p>
        </div>
        <div className="flex p-1 rounded-2xl surface-muted gap-1">
          <button
            type="button"
            onClick={() => setTheme("light")}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              theme === "light" ? "bg-[var(--bg-surface)] shadow-sm" : "text-[var(--text-muted)]"
            }`}
          >
            <Sun className="w-3.5 h-3.5" /> Light
          </button>
          <button
            type="button"
            onClick={() => setTheme("dark")}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
              theme === "dark" ? "bg-[var(--bg-surface)] shadow-sm" : "text-[var(--text-muted)]"
            }`}
          >
            <Moon className="w-3.5 h-3.5" /> Dark
          </button>
        </div>
      </div>

      {/* Auth / Profile */}
      {!user ? (
        <div className="surface-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-base">Account &amp; Synced Preferences</h2>
            <p className="text-xs text-[var(--text-muted)]">Sign up or log in to persist your planning defaults and saved trips.</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="px-4 py-2 rounded-xl surface-muted text-xs font-semibold"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => openAuthModal("signup")}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold"
            >
              Sign up
            </button>
          </div>
        </div>
      ) : (
        <>
          <form onSubmit={handleSavePrefs} className="surface-card rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base">Default Planning Preferences</h2>
                <p className="text-xs text-[var(--text-muted)]">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-500/10 inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" /> Log out
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Full Name</label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Default City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Default Budget (₹)</label>
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Default Group Size</label>
                <input
                  type="number"
                  value={groupSize}
                  onChange={(e) => setGroupSize(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Default Duration (h)</label>
                <input
                  type="number"
                  step={0.5}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Preferred Pace</label>
                <select
                  value={pace}
                  onChange={(e) => setPace(e.target.value as "relaxed" | "balanced" | "packed")}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                >
                  <option value="relaxed">Relaxed</option>
                  <option value="balanced">Balanced</option>
                  <option value="packed">Packed</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {INTERESTS.map((t) => {
                const active = interests.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setInterests((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]))
                    }
                    className={`px-3 py-1 rounded-full text-xs capitalize border ${
                      active
                        ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-text)]"
                        : "surface-muted border-transparent text-[var(--text-muted)]"
                    }`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save preferences
            </button>
          </form>

          <form onSubmit={handleChangePw} className="surface-card rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-base flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" /> Change Password
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="password"
                required
                placeholder="Current password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="New password (min 8 chars)"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl surface-muted text-xs font-semibold hover:border-[var(--accent)]">
              Update password
            </button>
          </form>
        </>
      )}

      {/* System / API Key transparency */}
      <div className="surface-card rounded-3xl p-6 space-y-3 text-xs">
        <h2 className="font-bold text-base flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[var(--accent)]" /> Environment &amp; Safety Info
        </h2>
        <div className="flex flex-wrap gap-2">
          <StatusBadge mode={status?.gemini.has_api_key ? "live-gemini" : "demo"} compact />
          <StatusBadge mode="python" label="Keys stay in backend .env" compact />
          <StatusBadge mode="sample" compact />
        </div>
        <p className="text-[var(--text-secondary)] leading-relaxed">
          To enable live Gemini calls, copy <code>.env.example</code> to <code>.env</code>, set{" "}
          <code>GEMINI_API_KEY</code> (default model: <code>{status?.gemini.configured_model ?? "gemini-3.5-flash-lite"}</code>),
          and restart the server. API keys are never sent to the browser.
        </p>
      </div>
    </div>
  );
}
