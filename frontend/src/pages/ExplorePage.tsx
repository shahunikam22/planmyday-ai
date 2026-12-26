import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Clock, CloudRain, IndianRupee, Plus, Search, Sparkles, Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { CITIES, INTERESTS, type Activity, type ActivitySearchResult } from "../types";

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [city, setCity] = useState(searchParams.get("city") || "All");
  const [category, setCategory] = useState("All");
  const [rainyOnly, setRainyOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [semanticMode, setSemanticMode] = useState(false);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [semanticResults, setSemanticResults] = useState<ActivitySearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [planningId, setPlanningId] = useState<string | null>(null);

  useEffect(() => {
    const cParam = searchParams.get("city");
    if (cParam && cParam !== city) setCity(cParam);
  }, [searchParams]);

  useEffect(() => {
    setLoading(true);
    if (semanticMode && query.trim().length >= 2) {
      api
        .semanticSearchActivities({ q: query.trim(), city, rainy_only: rainyOnly, top_k: 18 })
        .then(setSemanticResults)
        .catch(() => setSemanticResults([]))
        .finally(() => setLoading(false));
    } else {
      api
        .listActivities({
          city,
          category,
          rainy_only: rainyOnly,
          q: query.trim() || undefined,
        })
        .then(setActivities)
        .catch(() => setActivities([]))
        .finally(() => setLoading(false));
    }
  }, [city, category, rainyOnly, query, semanticMode]);

  const handlePlanAround = async (act: Activity) => {
    setPlanningId(act.id);
    try {
      const plan = await api.generatePlan({
        prompt: `Plan a day in ${act.city} featuring ${act.name} and similar ${act.category} experiences`,
        city: act.city,
        interests: [act.category],
        rainy_day_mode: act.rainy_day_friendly ? undefined : false,
      });
      navigate(`/plans/${plan.id}`);
    } finally {
      setPlanningId(null);
    }
  };

  const displayList: { activity: Activity; score?: number; method?: string }[] =
    semanticMode && query.trim().length >= 2
      ? semanticResults.map((r) => ({ activity: r.activity, score: r.similarity_score, method: r.search_method }))
      : activities.map((a) => ({ activity: a }));

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">Explore Catalog</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Sample Activities Directory</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            All 64 activities, estimated INR prices, and time windows are sample workshop data — verify locally before visiting.
          </p>
        </div>
        <StatusBadge mode="sample" />
      </div>

      {/* Filters */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-2xl surface-muted">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                semanticMode
                  ? "Semantic FAISS search e.g. 'quiet rainy museum for students'"
                  : "Filter by name, area, tag..."
              }
              className="flex-1 bg-transparent text-sm outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setSemanticMode((v) => !v)}
            className={`px-4 py-2 rounded-2xl text-xs font-semibold border transition inline-flex items-center justify-center gap-1.5 ${
              semanticMode
                ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-text)]"
                : "surface-muted border-[var(--border-subtle)] text-[var(--text-secondary)]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> FAISS ANN Semantic {semanticMode ? "ON" : "OFF"}
          </button>

          <label className="px-3.5 py-2 rounded-2xl surface-muted border border-[var(--border-subtle)] text-xs font-medium flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={rainyOnly}
              onChange={(e) => setRainyOnly(e.target.checked)}
              className="accent-sky-500"
            />
            <CloudRain className="w-3.5 h-3.5 text-sky-500" /> Rain-safe only
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {["All", ...CITIES].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setCity(c);
                if (c === "All") setSearchParams({});
                else setSearchParams({ city: c });
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${
                city === c
                  ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                  : "surface-muted text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {!semanticMode && (
          <div className="flex flex-wrap items-center gap-1.5">
            {["All", ...INTERESTS].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium capitalize border transition ${
                  category === cat
                    ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-text)]"
                    : "surface-muted border-transparent text-[var(--text-muted)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading activities...
        </div>
      ) : (
        <>
          <div className="text-xs text-[var(--text-muted)]">
            Showing <b>{displayList.length}</b> sample {displayList.length === 1 ? "activity" : "activities"}
            {semanticMode && query.trim().length >= 2 && " ranked by cosine similarity via FAISS IndexHNSWFlat"}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {displayList.map(({ activity: a, score }) => (
              <div key={a.id} className="surface-card rounded-2xl p-3 flex flex-col">
                <div className="relative aspect-[16/10] rounded-xl overflow-hidden mb-3 bg-[var(--bg-surface-muted)]">
                  <img src={a.image_path} alt={a.name} className="w-full h-full object-cover" />
                  <div className="absolute top-2 left-2 flex gap-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/60 text-white backdrop-blur-sm">
                      {a.city}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/90 text-slate-800">
                      Sample
                    </span>
                  </div>
                  {score !== undefined && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500 text-white">
                      sim {score.toFixed(2)}
                    </span>
                  )}
                </div>

                <div className="flex-1 flex flex-col px-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-sm leading-snug">{a.name}</h3>
                    {a.rainy_day_friendly && <CloudRain className="w-3.5 h-3.5 text-sky-500 shrink-0 mt-0.5" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 capitalize">
                    {a.area} · {a.category}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] mt-2 line-clamp-2 flex-1">{a.description}</p>

                  <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 text-[11px] font-medium text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-0.5">
                        <IndianRupee className="w-3 h-3 text-[var(--accent)]" />
                        {a.estimated_cost_per_person_inr === 0 ? "Free" : `${a.estimated_cost_per_person_inr}/p`}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3" /> {a.duration_minutes}m
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={planningId === a.id}
                      onClick={() => handlePlanAround(a)}
                      className="px-2.5 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-semibold inline-flex items-center gap-1 hover:opacity-90 disabled:opacity-50"
                    >
                      {planningId === a.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      Build plan
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
