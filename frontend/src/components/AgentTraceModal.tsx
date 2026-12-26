import { X, Wrench, BookOpen, Braces, FileText } from "lucide-react";
import type { Plan } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  plan: Plan;
}

export function AgentTraceModal({ open, onClose, plan }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="GenAI Pipeline and Agent Trace"
    >
      <div className="surface-card rounded-3xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <div>
            <h3 className="font-bold text-lg">GenAI Pipeline & Agent Trace</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Mode: {plan.generation_mode} · Model: {plan.model_used}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Trace modal"
            className="p-2 rounded-full hover:bg-[var(--bg-surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6 text-sm">
          {/* Structured Intent */}
          <section>
            <div className="flex items-center gap-2 font-semibold mb-2">
              <Braces className="w-4 h-4 text-[var(--accent)]" />
              Structured JSON Output (Validated by Pydantic `StructuredPlanIntent`)
            </div>
            <pre className="p-3.5 rounded-2xl surface-muted text-xs overflow-x-auto font-mono">
              {JSON.stringify(plan.structured_intent, null, 2)}
            </pre>
          </section>

          {/* Classification */}
          {plan.intent_classification?.predictions && (
            <section>
              <div className="font-semibold mb-2">
                Intent Classification ({plan.intent_classification.model_name})
              </div>
              <div className="flex flex-wrap gap-2">
                {plan.intent_classification.predictions.slice(0, 6).map((p) => (
                  <span
                    key={p.label}
                    className="px-2.5 py-1 rounded-full text-xs surface-muted border border-[var(--border-subtle)]"
                  >
                    {p.label}: <b>{Math.round(p.score * 100)}%</b>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Tool Trace */}
          <section>
            <div className="flex items-center gap-2 font-semibold mb-2">
              <Wrench className="w-4 h-4 text-[var(--accent)]" />
              Fixed-Tool Agent Calls ({plan.agent_trace.length} executed)
            </div>
            <div className="space-y-2">
              {plan.agent_trace.map((step, i) => (
                <div key={i} className="p-3 rounded-2xl surface-muted border border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--accent-text)]">
                      #{i + 1} {step.tool}()
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">{step.latency_ms} ms</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">{step.result_summary}</p>
                  <details className="mt-1.5">
                    <summary className="text-[11px] text-[var(--text-muted)] cursor-pointer">
                      View tool arguments
                    </summary>
                    <pre className="mt-1 text-[11px] font-mono overflow-x-auto opacity-80">
                      {JSON.stringify(step.args, null, 2)}
                    </pre>
                  </details>
                </div>
              ))}
            </div>
          </section>

          {/* RAG Sources */}
          <section>
            <div className="flex items-center gap-2 font-semibold mb-2">
              <BookOpen className="w-4 h-4 text-[var(--accent)]" />
              Retrieved RAG Sources (FAISS HNSW ANN)
            </div>
            <div className="space-y-2">
              {plan.rag_sources.map((src) => (
                <div key={src.source_id} className="p-3 rounded-2xl surface-muted border border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      [{src.source_id}] {src.title}
                    </span>
                    <span className="text-[11px] text-[var(--accent-text)] font-mono">
                      sim {src.similarity_score.toFixed(3)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">{src.snippet}</p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">{src.source_label}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Rendered Prompt Template */}
          {plan.prompt_template_used && (
            <section>
              <div className="flex items-center gap-2 font-semibold mb-2">
                <FileText className="w-4 h-4 text-[var(--accent)]" />
                Rendered Prompt Template (`plan_intent_extraction_v1`)
              </div>
              <pre className="p-3.5 rounded-2xl surface-muted text-xs whitespace-pre-wrap font-mono">
                {plan.prompt_template_used}
              </pre>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
