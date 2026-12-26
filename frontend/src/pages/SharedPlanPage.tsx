import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Clock, IndianRupee, Loader2, Users } from "lucide-react";
import { api } from "../lib/api";
import { PlanTimeline } from "../components/PlanTimeline";
import { StatusBadge } from "../components/StatusBadge";
import type { Plan } from "../types";

export function SharedPlanPage() {
  const { token } = useParams<{ token: string }>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .getSharedPlan(token)
      .then(setPlan)
      .catch((e) => setError(e instanceof Error ? e.message : "Shared plan not found"))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading shared itinerary...
      </div>
    );
  }

  if (error || !plan) {
    return (
      <div className="max-w-lg mx-auto p-12 text-center space-y-3">
        <p className="font-semibold text-red-500">{error || "Link unavailable"}</p>
        <Link to="/" className="text-xs text-[var(--accent-text)] underline">
          Go to PlanMyDay AI
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      <div className="surface-card rounded-3xl p-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          <StatusBadge mode="sample" compact />
          <StatusBadge mode="python" compact />
          <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
            Shared read-only link
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">{plan.title}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{plan.summary}</p>
        <div className="flex flex-wrap gap-4 text-xs font-medium text-[var(--text-muted)]">
          <span>{plan.city}</span>
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" /> {plan.group_size} people
          </span>
          <span className="inline-flex items-center gap-1">
            <IndianRupee className="w-3.5 h-3.5 text-[var(--accent)]" /> ₹{plan.computed_group_cost_inr} grp (₹
            {plan.computed_per_person_cost_inr}/person)
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> {plan.computed_total_minutes} min
          </span>
        </div>
      </div>

      <PlanTimeline items={plan.items} />
    </div>
  );
}
