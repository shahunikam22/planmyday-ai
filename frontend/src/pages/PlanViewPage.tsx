import { useEffect, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  CloudRain,
  Copy,
  Edit3,
  FlaskConical,
  IndianRupee,
  Loader2,
  MessageSquare,
  Save,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { PlanTimeline } from "../components/PlanTimeline";
import { StatusBadge } from "../components/StatusBadge";
import { AgentTraceModal } from "../components/AgentTraceModal";
import type { Plan, PlanAlternative, PlanItem } from "../types";

export function PlanViewPage() {
  const { planId } = useParams<{ planId: string }>();
  const navigate = useNavigate();

  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftItems, setDraftItems] = useState<PlanItem[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    if (!planId) return;
    setLoading(true);
    api
      .getPlan(planId)
      .then((p) => {
        setPlan(p);
        setDraftTitle(p.title);
        setDraftItems(p.items);
        if (p.share_token) setShareUrl(`${window.location.origin}/share/${p.share_token}`);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load plan"))
      .finally(() => setLoading(false));
  }, [planId]);

  const handleToggleSave = async () => {
    if (!plan) return;
    const updated = await api.toggleSavePlan(plan.id);
    setPlan(updated);
    showToast(updated.is_saved ? "Saved to your library!" : "Removed from saved plans.");
  };

  const handleShare = async () => {
    if (!plan) return;
    const res = await api.sharePlan(plan.id);
    const full = `${window.location.origin}${res.share_path}`;
    setShareUrl(full);
    try {
      await navigator.clipboard.writeText(full);
      showToast("Share link copied to clipboard!");
    } catch {
      showToast("Share link generated below.");
    }
  };

  const handleDelete = async () => {
    if (!plan) return;
    if (!window.confirm("Delete this itinerary permanently?")) return;
    await api.deletePlan(plan.id);
    navigate("/saved");
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    setDraftItems((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleRemove = (idx: number) => {
    setDraftItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleReplaceWith = (idx: number, alt: PlanAlternative) => {
    setDraftItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              activity_id: alt.id,
              duration_minutes: alt.duration_minutes,
              activity: {
                ...it.activity,
                id: alt.id,
                name: alt.name,
                area: alt.area,
                category: alt.category,
                estimated_cost_per_person_inr: alt.estimated_cost_per_person_inr,
                duration_minutes: alt.duration_minutes,
                rainy_day_friendly: alt.rainy_day_friendly,
              },
            }
          : it
      )
    );
    showToast(`Queued swap to ${alt.name}. Click "Save edits" to recompute in Python.`);
  };

  const handleNoteChange = (idx: number, note: string) => {
    setDraftItems((prev) => prev.map((it, i) => (i === idx ? { ...it, custom_note: note } : it)));
  };

  const handleSaveEdits = async () => {
    if (!plan) return;
    setSavingEdit(true);
    try {
      const updated = await api.updatePlan(plan.id, {
        title: draftTitle,
        items: draftItems.map((it) => ({
          activity_id: it.activity_id,
          custom_note: it.custom_note,
          duration_minutes: it.duration_minutes,
        })),
      });
      setPlan(updated);
      setDraftItems(updated.items);
      setDraftTitle(updated.title);
      setEditMode(false);
      showToast("Saved & recomputed costs/times in Python!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save edits");
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading itinerary...
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div className="max-w-xl mx-auto p-10 text-center space-y-3">
        <p className="text-red-500 font-semibold">{error || "Plan not found"}</p>
        <Link to="/planner" className="text-xs text-[var(--accent-text)] underline">
          Create a new plan
        </Link>
      </div>
    );
  }

  const pctUsed = Math.min(100, Math.round((plan.computed_group_cost_inr / Math.max(1, plan.budget_total_inr)) * 100));

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-6 z-50 px-4 py-2.5 rounded-2xl bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-medium shadow-xl">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="surface-card rounded-3xl p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge mode={plan.generation_mode === "live-gemini" ? "live-gemini" : "demo"} compact />
          <StatusBadge mode="sample" compact />
          <StatusBadge mode="python" compact />
          {plan.rainy_day_mode && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/20">
              <CloudRain className="w-3 h-3" /> Rainy-Day Mode
            </span>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            {editMode ? (
              <input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl surface-muted font-bold text-xl outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              />
            ) : (
              <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">{plan.title}</h1>
            )}
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{plan.summary}</p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)] pt-1">
              <span>{plan.city}</span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> {plan.group_size} people
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {plan.computed_total_minutes} min / {plan.duration_hours}h window
              </span>
              {plan.weather?.condition && (
                <span>
                  Weather: {plan.weather.condition}
                  {plan.weather.temperature_c != null ? ` (${plan.weather.temperature_c}°C)` : ""}
                  {!plan.weather.is_live ? " · offline" : ""}
                </span>
              )}
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap gap-2 shrink-0">
            <Link
              to={`/chat?plan=${plan.id}`}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
            >
              <MessageSquare className="w-3.5 h-3.5" /> Edit in Chat
            </Link>
            <button
              type="button"
              onClick={handleToggleSave}
              className="px-3.5 py-2 rounded-xl surface-muted text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[var(--accent)]"
            >
              {plan.is_saved ? (
                <>
                  <BookmarkCheck className="w-3.5 h-3.5 text-[var(--accent)]" /> Saved
                </>
              ) : (
                <>
                  <Bookmark className="w-3.5 h-3.5" /> Save
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                if (editMode) {
                  setEditMode(false);
                  setDraftItems(plan.items);
                  setDraftTitle(plan.title);
                } else {
                  setEditMode(true);
                }
              }}
              className="px-3.5 py-2 rounded-xl surface-muted text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" /> {editMode ? "Cancel" : "Edit"}
            </button>
            {editMode && (
              <button
                type="button"
                disabled={savingEdit}
                onClick={handleSaveEdits}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {savingEdit ? "Saving..." : "Save edits"}
              </button>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="px-3.5 py-2 rounded-xl surface-muted text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" /> Share
            </button>
            <button
              type="button"
              onClick={() => setTraceOpen(true)}
              className="px-3.5 py-2 rounded-xl surface-muted text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[var(--accent)]" /> AI Trace
            </button>
            <button
              type="button"
              onClick={handleDelete}
              title="Delete plan"
              className="p-2 rounded-xl text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {shareUrl && (
          <div className="p-3 rounded-2xl surface-muted flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono">{shareUrl}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(shareUrl);
                showToast("Copied link!");
              }}
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)]"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
        )}
      </div>

      {/* Main Content Split */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg">Timed Itinerary ({plan.items.length} stops)</h2>
            {editMode && <span className="text-xs text-[var(--accent-text)]">Edit mode active — reorder, swap or remove</span>}
          </div>
          <PlanTimeline
            items={editMode ? draftItems : plan.items}
            editable={editMode}
            onMove={handleMove}
            onRemove={handleRemove}
            onReplaceWith={handleReplaceWith}
            onNoteChange={handleNoteChange}
          />
        </div>

        {/* Side Arithmetic & Validation Panel */}
        <div className="space-y-4">
          {/* Cost Card */}
          <div className="surface-card rounded-2xl p-5 space-y-4">
            <h3 className="font-bold text-base flex items-center gap-1.5">
              <IndianRupee className="w-4 h-4 text-[var(--accent)]" /> Cost Breakdown (Python)
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl surface-muted">
                <div className="text-[11px] text-[var(--text-muted)]">Group Total</div>
                <div className="text-xl font-extrabold">₹{plan.computed_group_cost_inr}</div>
              </div>
              <div className="p-3 rounded-xl surface-muted">
                <div className="text-[11px] text-[var(--text-muted)]">Per Person</div>
                <div className="text-xl font-extrabold">₹{plan.computed_per_person_cost_inr}</div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Activity estimates</span>
                <span className="font-semibold">
                  ₹{plan.computed_group_cost_inr - plan.computed_transit_buffer_inr}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Transit buffer (sample)</span>
                <span className="font-semibold">₹{plan.computed_transit_buffer_inr}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-[var(--border-subtle)]">
                <span className="text-[var(--text-secondary)]">Target budget</span>
                <span className="font-semibold">₹{plan.budget_total_inr}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Remaining</span>
                <span className={`font-bold ${plan.computed_remaining_inr >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}>
                  ₹{plan.computed_remaining_inr}
                </span>
              </div>
            </div>

            <div>
              <div className="h-2 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    plan.computed_remaining_inr >= 0 ? "bg-gradient-to-r from-amber-400 to-orange-500" : "bg-red-500"
                  }`}
                  style={{ width: `${pctUsed}%` }}
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">{pctUsed}% of sample budget used</p>
            </div>
          </div>

          {/* Validation Checks */}
          <div className="surface-card rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-base">Schedule Validator</h3>
            <div className="space-y-2">
              {(plan.validation?.checks ?? []).map((chk) => (
                <div key={chk.name} className="flex items-start gap-2 text-xs">
                  {chk.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">{chk.name}</div>
                    <div className="text-[var(--text-muted)]">{chk.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Cited RAG Sources */}
          <div className="surface-card rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-base">RAG Sources ({plan.rag_sources.length})</h3>
            <div className="space-y-2">
              {plan.rag_sources.slice(0, 4).map((s) => (
                <div key={s.source_id} className="p-2.5 rounded-xl surface-muted text-xs">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span className="truncate">{s.title}</span>
                    <span className="font-mono text-[10px] text-[var(--accent-text)] shrink-0">
                      {s.similarity_score.toFixed(2)}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5">[{s.source_id}] · {s.source_label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <AgentTraceModal open={traceOpen} onClose={() => setTraceOpen(false)} plan={plan} />
    </div>
  );
}
