import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Clock, ExternalLink, IndianRupee, Loader2, MessageSquare, Share2, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import type { PlanSummary } from "../types";

export function SavedPage() {
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api
      .listPlans(showSavedOnly)
      .then(setPlans)
      .catch(() => setPlans([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [showSavedOnly]);

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this itinerary?")) return;
    await api.deletePlan(id);
    setPlans((prev) => prev.filter((p) => p.id !== id));
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">Library</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold">Saved &amp; Recent Plans</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Reopen, chat-edit, share, or remove your itineraries.
          </p>
        </div>

        <div className="flex p-1 rounded-xl surface-muted text-xs font-medium">
          <button
            type="button"
            onClick={() => setShowSavedOnly(false)}
            className={`px-3 py-1.5 rounded-lg transition ${!showSavedOnly ? "bg-[var(--bg-surface)] shadow-sm" : "text-[var(--text-muted)]"}`}
          >
            All Plans
          </button>
          <button
            type="button"
            onClick={() => setShowSavedOnly(true)}
            className={`px-3 py-1.5 rounded-lg transition ${showSavedOnly ? "bg-[var(--bg-surface)] shadow-sm" : "text-[var(--text-muted)]"}`}
          >
            Bookmarked Only
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading plans...
        </div>
      ) : plans.length === 0 ? (
        <div className="surface-muted rounded-3xl p-10 text-center space-y-3">
          <Bookmark className="w-8 h-8 text-[var(--accent)] mx-auto" />
          <p className="font-semibold">No plans found</p>
          <Link
            to="/planner"
            className="inline-block px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold"
          >
            Create your first plan
          </Link>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {plans.map((p) => (
            <div key={p.id} className="surface-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge mode={p.generation_mode === "live-gemini" ? "live-gemini" : "demo"} compact />
                  {p.is_saved && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-500/12 text-amber-700 dark:text-amber-300">
                      <Bookmark className="w-3 h-3 fill-current" /> Saved
                    </span>
                  )}
                  {p.share_token && (
                    <Link
                      to={`/share/${p.share_token}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    >
                      <Share2 className="w-3 h-3" /> Shared
                    </Link>
                  )}
                </div>
                <Link to={`/plans/${p.id}`} className="block font-bold text-base hover:text-[var(--accent-text)] leading-snug">
                  {p.title}
                </Link>
                <div className="flex flex-wrap gap-3 text-xs text-[var(--text-muted)]">
                  <span>{p.city}</span>
                  <span className="inline-flex items-center gap-0.5">
                    <IndianRupee className="w-3 h-3" /> ₹{p.computed_group_cost_inr} grp
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Clock className="w-3 h-3" /> {p.duration_hours}h · {p.item_count} stops
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] gap-2">
                <div className="flex gap-2">
                  <Link
                    to={`/plans/${p.id}`}
                    className="px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View
                  </Link>
                  <Link
                    to={`/chat?plan=${p.id}`}
                    className="px-3 py-1.5 rounded-xl surface-muted text-xs font-medium inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Chat
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  className="p-2 rounded-xl text-red-500 hover:bg-red-500/10"
                  title="Delete plan"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
