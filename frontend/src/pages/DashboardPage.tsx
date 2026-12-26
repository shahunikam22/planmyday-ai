import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bookmark,
  Clock,
  Compass,
  FlaskConical,
  IndianRupee,
  MessageSquare,
  PenSquare,
  Share2,
  Sparkles,
} from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { PromptBar } from "../components/PromptBar";
import { StatusBadge } from "../components/StatusBadge";
import type { DashboardStats, GenAIStatus, PlanSummary } from "../types";

export function DashboardPage() {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [genai, setGenai] = useState<GenAIStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.dashboardStats().then(setStats).catch(() => {});
    api.listPlans(false).then(setPlans).catch(() => {});
    api.genaiStatus().then(setGenai).catch(() => {});
  }, [user]);

  const handleQuickPlan = async (text: string) => {
    setBusy(true);
    try {
      const p = await api.generatePlan({ prompt: text });
      navigate(`/plans/${p.id}`);
    } catch {
      navigate(`/planner?prompt=${encodeURIComponent(text)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">Dashboard</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold">
            {user ? `Welcome back, ${user.full_name.split(" ")[0]}` : "PlanMyDay AI Studio"}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {user
              ? `Default city: ${user.default_city} · Budget ₹${user.default_budget_inr} · Group of ${user.default_group_size}`
              : "Exploring in guest mode. Log in to keep personal saved plans & preferences synced."}
          </p>
        </div>
        {!user && (
          <button
            type="button"
            onClick={() => openAuthModal("signup")}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold shadow-sm hover:opacity-95"
          >
            Create free account
          </button>
        )}
      </div>

      {/* Quick Prompt */}
      <PromptBar
        value={prompt}
        onChange={setPrompt}
        onSubmit={handleQuickPlan}
        loading={busy}
        size="compact"
        className="max-w-full"
      />

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Plans Created", value: stats?.total_plans ?? 0, icon: PenSquare },
          { label: "Saved Plans", value: stats?.saved_plans ?? 0, icon: Bookmark },
          { label: "Sample Activities", value: stats?.total_sample_activities ?? 64, icon: Compass },
          { label: "Shared Links", value: stats?.shared_plans ?? 0, icon: Share2 },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="surface-card rounded-2xl p-4 sm:p-5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center mb-3">
              <Icon className="w-4 h-4" />
            </div>
            <div className="text-2xl font-extrabold">{value}</div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">{label}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent Plans */}
        <section className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg">Recent Itineraries</h2>
            <Link to="/planner" className="text-xs font-semibold text-[var(--accent-text)] hover:underline">
              + New plan
            </Link>
          </div>

          {plans.length === 0 ? (
            <div className="surface-muted rounded-2xl p-8 text-center">
              <Sparkles className="w-8 h-8 text-[var(--accent)] mx-auto mb-2" />
              <p className="text-sm font-medium">No itineraries yet</p>
              <p className="text-xs text-[var(--text-muted)] mt-1 mb-4">
                Try the Pune ₹1,000 example above or open the guided Planner.
              </p>
              <button
                type="button"
                onClick={() =>
                  handleQuickPlan("I have ₹1,000, five hours and three friends. Plan something exciting in Pune.")
                }
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold"
              >
                Generate Pune ₹1,000 Demo Plan
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {plans.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="surface-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--accent)]/40 transition"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/plans/${p.id}`} className="font-bold text-sm hover:text-[var(--accent-text)] truncate">
                        {p.title}
                      </Link>
                      <StatusBadge mode={p.generation_mode === "live-gemini" ? "live-gemini" : "demo"} compact />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)] mt-1">
                      <span>{p.city}</span>
                      <span className="inline-flex items-center gap-1">
                        <IndianRupee className="w-3 h-3" /> ₹{p.computed_group_cost_inr} grp (₹
                        {p.computed_per_person_cost_inr}/p)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {p.duration_hours}h · {p.item_count} stops
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      to={`/chat?plan=${p.id}`}
                      className="px-3 py-1.5 rounded-xl surface-muted text-xs font-medium inline-flex items-center gap-1 hover:border-[var(--accent)]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Chat
                    </Link>
                    <Link
                      to={`/plans/${p.id}`}
                      className="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-semibold"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live GenAI Stack Health */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg">GenAI Stack Status</h2>
            <Link to="/genai-lab" className="text-xs font-semibold text-[var(--accent-text)] hover:underline">
              Open Lab →
            </Link>
          </div>
          <div className="surface-card rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">LLM Engine</span>
              <StatusBadge
                mode={genai?.gemini.has_api_key ? "live-gemini" : "demo"}
                label={genai?.gemini.has_api_key ? genai.gemini.configured_model : "Demo Mode"}
                compact
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Embeddings</span>
              <StatusBadge
                mode={genai?.embeddings.is_neural ? "neural" : "sample"}
                label={genai?.embeddings.is_neural ? "MiniLM-L6-v2" : "384d Fallback"}
                compact
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Zero-Shot Classifier</span>
              <StatusBadge
                mode={genai?.classifier.is_neural ? "neural" : "sample"}
                label={genai?.classifier.is_neural ? "DeBERTa-v3" : "Cosine Fallback"}
                compact
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Sampling Lab LM</span>
              <StatusBadge
                mode={genai?.sampling.is_neural ? "neural" : "sample"}
                label={genai?.sampling.is_neural ? "distilgpt2" : "Bigram Math"}
                compact
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Vector DB (FAISS)</span>
              <span className="font-mono text-[11px] font-semibold">
                HNSW · {genai?.vector_store.ntotal ?? 82} vectors
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Agent Tools</span>
              <span className="font-mono text-[11px] font-semibold">{genai?.agent_tools.length ?? 8} fixed tools</span>
            </div>
            <Link
              to="/genai-lab"
              className="mt-2 w-full py-2 rounded-xl surface-muted font-semibold flex items-center justify-center gap-1.5 hover:border-[var(--accent)]"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[var(--accent)]" /> Experiment in GenAI Lab
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
