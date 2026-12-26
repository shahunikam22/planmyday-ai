import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock, Compass, FlaskConical, IndianRupee, ShieldCheck, Sparkles, CloudRain } from "lucide-react";
import { PromptBar } from "../components/PromptBar";
import { StatusBadge } from "../components/StatusBadge";
import { api } from "../lib/api";
import { CITY_BLURBS, type CatalogMeta } from "../types";

const QUICK_CHIPS = [
  {
    emoji: "🌄",
    text: "I have ₹1,000, five hours and three friends. Plan something exciting in Pune.",
  },
  {
    emoji: "🌴",
    text: "Sunset beach, Fontainhas walk and coastal snacks in Goa under ₹1,000 for 3 friends",
  },
  {
    emoji: "🌧️",
    text: "Rainy-day indoor cafes, museums and games in Mumbai under ₹1,200 for 3 friends",
  },
  {
    emoji: "🔬",
    text: "Science museum, botanical garden & filter coffee in Bengaluru for ₹900, 4 people",
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.catalogMeta().then(setMeta).catch(() => {});
  }, []);

  const handleGenerate = async (text: string) => {
    setLoading(true);
    try {
      const plan = await api.generatePlan({ prompt: text });
      navigate(`/plans/${plan.id}`);
    } catch {
      navigate(`/planner?prompt=${encodeURIComponent(text)}`);
    } finally {
      setLoading(false);
    }
  };

  const cities = meta?.cities ?? [
    { city: "Pune", count: 18, min_cost_inr: 0, max_cost_inr: 350, indoor_count: 9, image_path: "/images/city-pune.jpg" },
    { city: "Mumbai", count: 12, min_cost_inr: 0, max_cost_inr: 280, indoor_count: 5, image_path: "/images/city-mumbai.jpg" },
    { city: "Bengaluru", count: 12, min_cost_inr: 0, max_cost_inr: 260, indoor_count: 7, image_path: "/images/city-bengaluru.jpg" },
    { city: "Delhi", count: 8, min_cost_inr: 0, max_cost_inr: 200, indoor_count: 3, image_path: "/images/city-delhi.jpg" },
    { city: "Jaipur", count: 7, min_cost_inr: 0, max_cost_inr: 220, indoor_count: 3, image_path: "/images/city-jaipur.jpg" },
    { city: "Hyderabad", count: 7, min_cost_inr: 0, max_cost_inr: 240, indoor_count: 4, image_path: "/images/city-hyderabad.jpg" },
    { city: "Goa", count: 10, min_cost_inr: 0, max_cost_inr: 180, indoor_count: 5, image_path: "/images/city-goa.jpg" },
  ];

  return (
    <div className="flex flex-col">
      {/* Scenic Misty Hero Section matching reference aesthetic */}
      <section className="relative overflow-hidden px-4 sm:px-8 pt-14 pb-10 sm:pt-20 sm:pb-12">
        <img
          src="/images/hero-mist.jpg"
          alt="Misty serene mountains"
          className="absolute inset-0 w-full h-full object-cover object-top select-none pointer-events-none"
        />
        <div className="absolute inset-0 hero-fade pointer-events-none" />

        <div className="relative z-10 max-w-4xl mx-auto flex flex-col items-center text-center">
          {/* Mascot / Logo Avatar */}
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 p-1 shadow-xl shadow-amber-500/20 mb-4 ring-4 ring-white/70 dark:ring-slate-900/60">
            <div className="w-full h-full rounded-full bg-white/95 dark:bg-slate-900/90 flex items-center justify-center">
              <Compass className="w-7 h-7 text-amber-500" />
            </div>
          </div>

          <p className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] mb-2">
            Welcome to PlanMyDay AI
          </p>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--text-primary)] leading-[1.12] max-w-3xl">
            Don&apos;t just plan your day.
            <br className="hidden sm:block" /> Create an experience.
          </h1>
          <p className="mt-3.5 text-sm sm:text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
            Describe your budget, hours, group size, and city in plain language. Get a timed schedule with pure-Python
            cost arithmetic, cited RAG sources, and live chat editing.
          </p>

          {/* Pill Prompt Bar */}
          <div className="mt-8 w-full flex justify-center">
            <PromptBar value={prompt} onChange={setPrompt} onSubmit={handleGenerate} loading={loading} />
          </div>

          {/* Quick Suggestion Chips */}
          <div className="mt-5 flex flex-wrap justify-center gap-2 max-w-4xl">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.text}
                type="button"
                onClick={() => {
                  setPrompt(chip.text);
                  handleGenerate(chip.text);
                }}
                disabled={loading}
                className="px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--bg-surface)]/85 hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 disabled:opacity-50 max-w-xs sm:max-w-sm truncate"
              >
                <span className="mr-1.5">{chip.emoji}</span>
                {chip.text}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Popular Experiences Grid (mirroring reference layout!) */}
      <section className="px-5 sm:px-10 py-6 max-w-6xl mx-auto w-full">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg sm:text-xl font-bold">Popular Cities &amp; Experiences</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {meta?.total_activities ?? 74} curated sample activities · Estimated INR prices (verify locally)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge mode="sample" compact />
            <button
              type="button"
              onClick={() => navigate("/explore")}
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
            >
              Browse all →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {cities.map((c) => (
            <button
              key={c.city}
              type="button"
              onClick={() => navigate(`/explore?city=${encodeURIComponent(c.city)}`)}
              className="group text-left surface-card rounded-2xl p-2.5 hover:shadow-lg hover:-translate-y-0.5 transition duration-200"
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl mb-3 bg-[var(--bg-surface-muted)]">
                <img
                  src={c.image_path}
                  alt={c.city}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
              </div>
              <div className="px-1.5 pb-1.5">
                <h3 className="font-bold text-[15px] text-[var(--text-primary)]">{c.city}</h3>
                <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2 leading-relaxed">
                  {CITY_BLURBS[c.city] ?? "Explore curated sample day-outings and budget-friendly stops."}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <IndianRupee className="w-3 h-3 text-[var(--accent)]" />
                    {c.min_cost_inr}–{c.max_cost_inr} /p est.
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {c.count} stops
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <CloudRain className="w-3 h-3 text-sky-500" /> {c.indoor_count} indoor
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Workshop GenAI Concepts Strip */}
        <div className="mt-8 surface-muted rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-sm">
                <FlaskConical className="w-4 h-4 text-[var(--accent)]" /> Built for the B.Tech GenAI Workshop
              </span>
              <StatusBadge mode="python" compact />
            </div>
            <p className="text-xs text-[var(--text-secondary)] max-w-2xl">
              Inspect every GenAI building block live: Prompt templates &amp; Pydantic JSON, Temperature / Top-K / Top-P
              sampling lab, Hugging Face classification &amp; embeddings, FAISS HNSW ANN search, cited RAG, and the
              fixed 8-tool agent.
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate("/planner")}
              className="px-4 py-2 rounded-xl text-xs font-semibold surface-card hover:border-[var(--accent)] transition inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" /> Form Planner
            </button>
            <button
              type="button"
              onClick={() => navigate("/genai-lab")}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm hover:opacity-95 transition inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Open GenAI Lab
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
