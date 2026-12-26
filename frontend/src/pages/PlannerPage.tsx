import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CloudRain, Loader2, Sparkles, SlidersHorizontal, Wand2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { CITIES, INTERESTS } from "../types";
import { StatusBadge } from "../components/StatusBadge";

export function PlannerPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<"prompt" | "form">(searchParams.get("prompt") ? "prompt" : "form");
  const [prompt, setPrompt] = useState(
    searchParams.get("prompt") || "I have ₹1,000, five hours and three friends. Plan something exciting in Pune."
  );
  const [city, setCity] = useState(searchParams.get("city") || user?.default_city || "Pune");
  const [budget, setBudget] = useState(user?.default_budget_inr || 1000);
  const [groupSize, setGroupSize] = useState(user?.default_group_size || 4);
  const [durationHours, setDurationHours] = useState(user?.default_duration_hours || 5);
  const [startTime, setStartTime] = useState("10:00");
  const [pace, setPace] = useState<"relaxed" | "balanced" | "packed">(user?.preferred_pace || "balanced");
  const [interests, setInterests] = useState<string[]>(user?.preferred_interests?.length ? user.preferred_interests : ["heritage", "food", "adventure"]);
  const [rainyDay, setRainyDay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleInterest = (tag: string) => {
    setInterests((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload =
        tab === "prompt"
          ? { prompt }
          : {
              prompt: prompt.trim() || undefined,
              city,
              budget_total_inr: Number(budget),
              group_size: Number(groupSize),
              duration_hours: Number(durationHours),
              start_time_hhmm: startTime,
              interests,
              pace,
              rainy_day_mode: rainyDay,
            };
      const plan = await api.generatePlan(payload);
      navigate(`/plans/${plan.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate plan");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">AI Day Planner</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Design your ideal day</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Use plain English or fine-tune every constraint. Python handles all budget &amp; clock arithmetic.
          </p>
        </div>
        <StatusBadge mode="python" />
      </div>

      {/* Mode Switch */}
      <div className="flex gap-2 p-1.5 rounded-2xl surface-muted max-w-sm">
        <button
          type="button"
          onClick={() => setTab("form")}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            tab === "form" ? "bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]" : "text-[var(--text-muted)]"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" /> Guided Form
        </button>
        <button
          type="button"
          onClick={() => setTab("prompt")}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
            tab === "prompt" ? "bg-[var(--bg-surface)] shadow-sm text-[var(--text-primary)]" : "text-[var(--text-muted)]"
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" /> Plain Language
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-300 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="surface-card rounded-3xl p-6 space-y-6">
        {tab === "prompt" ? (
          <div className="space-y-3">
            <label className="text-sm font-semibold">Describe your day in plain language</label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. I have ₹1,000, five hours and three friends. Plan something exciting in Pune."
              className="w-full p-4 rounded-2xl surface-muted outline-none text-sm leading-relaxed focus:ring-2 focus:ring-[var(--accent)]/40"
            />
            <div className="flex flex-wrap gap-2">
              {[
                "I have ₹1,000, five hours and three friends. Plan something exciting in Pune.",
                "Rainy day museum, café and games in Bengaluru for 3 people, ₹1,000 budget",
                "Calm sunset lakeside and street snacks in Hyderabad for a couple, ₹600",
                "Beach sunset, Fontainhas heritage & coastal café in Goa for 4 friends under ₹1,000",
                "Half day heritage circuit in Delhi for 4 friends under ₹800",
              ].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setPrompt(ex)}
                  className="text-[11px] px-3 py-1.5 rounded-full surface-muted hover:border-[var(--accent)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Total Group Budget (₹)</label>
                <input
                  type="number"
                  min={100}
                  max={100000}
                  step={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  ≈ ₹{Math.floor(budget / Math.max(1, groupSize))} per person
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Group Size (incl. you)</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={groupSize}
                  onChange={(e) => setGroupSize(Number(e.target.value))}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Duration (hours)</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  step={0.5}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Start Time</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">Pace</label>
                <select
                  value={pace}
                  onChange={(e) => setPace(e.target.value as "relaxed" | "balanced" | "packed")}
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                >
                  <option value="relaxed">Relaxed (extra buffer)</option>
                  <option value="balanced">Balanced</option>
                  <option value="packed">Packed (more stops)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-2">Interests</label>
              <div className="flex flex-wrap gap-2">
                {INTERESTS.map((tag) => {
                  const active = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border transition ${
                        active
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-text)]"
                          : "surface-muted border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-3 p-3.5 rounded-2xl surface-muted cursor-pointer">
              <input
                type="checkbox"
                checked={rainyDay}
                onChange={(e) => setRainyDay(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <CloudRain className="w-4 h-4 text-sky-500" />
              <div className="text-xs">
                <div className="font-semibold">Rainy-Day Indoor Mode</div>
                <div className="text-[var(--text-muted)]">Prefer covered, indoor, monsoon-friendly activities only</div>
              </div>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <p className="text-[11px] text-[var(--text-muted)]">
            Uses prompt template → Pydantic JSON → classification → FAISS HNSW RAG → 8 Python tools.
          </p>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold shadow-md shadow-amber-500/20 hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2 transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? "Building schedule..." : "Build my itinerary"}
          </button>
        </div>
      </form>
    </div>
  );
}
