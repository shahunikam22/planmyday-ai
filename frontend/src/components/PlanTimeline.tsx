import { ArrowDown, ArrowUp, Car, Clock, CloudRain, IndianRupee, RefreshCw, Trash2, Sparkles } from "lucide-react";
import type { PlanAlternative, PlanItem } from "../types";

interface Props {
  items: PlanItem[];
  editable?: boolean;
  onMove?: (index: number, direction: -1 | 1) => void;
  onRemove?: (index: number) => void;
  onReplaceWith?: (index: number, alt: PlanAlternative) => void;
  onNoteChange?: (index: number, note: string) => void;
}

export function PlanTimeline({
  items,
  editable = false,
  onMove,
  onRemove,
  onReplaceWith,
  onNoteChange,
}: Props) {
  if (!items.length) {
    return (
      <div className="surface-muted rounded-2xl p-8 text-center text-sm text-[var(--text-muted)]">
        No stops in this itinerary yet. Add activities from Explore or ask the Chat assistant!
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((item, idx) => (
        <div key={`${item.activity_id}-${idx}`}>
          {item.travel_minutes_from_prev > 0 && (
            <div className="flex items-center gap-2 pl-5 py-1.5 text-xs text-[var(--text-muted)]">
              <div className="w-px h-5 bg-[var(--border-strong)] ml-2.5 mr-1" />
              <Car className="w-3.5 h-3.5" />
              <span>
                Est. {item.travel_minutes_from_prev} min buffer · ₹{item.travel_cost_group_inr} group transit (sample rule)
              </span>
            </div>
          )}

          <div className="surface-card rounded-2xl p-4 sm:p-5 transition hover:border-[var(--accent)]/40">
            <div className="flex flex-col sm:flex-row gap-4">
              {/* Time Column */}
              <div className="sm:w-28 shrink-0 flex sm:flex-col items-center sm:items-start justify-between sm:justify-start gap-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white text-xs font-bold flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-sm">{item.start_time}</span>
                </div>
                <div className="text-xs text-[var(--text-muted)] sm:pl-8">to {item.end_time}</div>
                <div className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] sm:pl-8">
                  <Clock className="w-3 h-3" /> {item.duration_minutes}m
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-base leading-snug">{item.activity.name}</h4>
                      {item.activity.rainy_day_friendly && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-sky-500/12 text-sky-700 dark:text-sky-300">
                          <CloudRain className="w-3 h-3" /> Rain-safe
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {item.activity.area} · <span className="capitalize">{item.activity.category}</span> ·{" "}
                      {item.activity.price_source_label}
                    </p>
                  </div>

                  {/* Cost badge */}
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 font-bold text-sm">
                      <IndianRupee className="w-3.5 h-3.5 text-[var(--accent)]" />
                      {item.activity_cost_group_inr === 0 ? "Free" : `₹${item.activity_cost_group_inr} grp`}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {item.activity_cost_per_person_inr === 0
                        ? "₹0 / person"
                        : `₹${item.activity_cost_per_person_inr} / person est.`}
                    </div>
                  </div>
                </div>

                {/* Why recommended */}
                <p className="mt-2.5 text-xs sm:text-[13px] text-[var(--text-secondary)] flex items-start gap-1.5 leading-relaxed">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                  <span>{item.reason}</span>
                </p>

                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {item.activity.suggested_window_note}
                </p>

                {/* Editable note */}
                {editable && onNoteChange && (
                  <input
                    value={item.custom_note}
                    onChange={(e) => onNoteChange(idx, e.target.value)}
                    placeholder="Add a personal note for your group..."
                    className="mt-2.5 w-full px-3 py-1.5 rounded-xl surface-muted text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]/30"
                  />
                )}
                {!editable && item.custom_note && (
                  <div className="mt-2 px-3 py-1.5 rounded-xl surface-muted text-xs italic text-[var(--text-secondary)]">
                    Note: {item.custom_note}
                  </div>
                )}

                {/* Controls + Alternatives */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  {item.alternatives.length > 0 && (
                    <details className="text-xs group w-full sm:w-auto">
                      <summary className="cursor-pointer inline-flex items-center gap-1.5 text-[var(--accent-text)] font-medium hover:underline">
                        <RefreshCw className="w-3.5 h-3.5" />
                        {item.alternatives.length} alternatives
                      </summary>
                      <div className="mt-2 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {item.alternatives.map((alt) => (
                          <div
                            key={alt.id}
                            className="p-2.5 rounded-xl surface-muted border border-[var(--border-subtle)] flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-xs leading-snug">{alt.name}</div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {alt.area} · ₹{alt.estimated_cost_per_person_inr}/p · {alt.duration_minutes}m
                              </div>
                            </div>
                            {editable && onReplaceWith && (
                              <button
                                type="button"
                                onClick={() => onReplaceWith(idx, alt)}
                                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-90"
                              >
                                Swap in
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {editable && (
                    <div className="flex items-center gap-1 ml-auto">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMove?.(idx, -1)}
                        title="Move earlier"
                        className="p-1.5 rounded-lg surface-muted disabled:opacity-30 hover:border-[var(--accent)]"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => onMove?.(idx, 1)}
                        title="Move later"
                        className="p-1.5 rounded-lg surface-muted disabled:opacity-30 hover:border-[var(--accent)]"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove?.(idx)}
                        title="Remove stop"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
