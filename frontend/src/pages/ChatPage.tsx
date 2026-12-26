import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUp, Bot, Clock, IndianRupee, Loader2, Sparkles, User, Wrench } from "lucide-react";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import type { ChatMessage, Plan, PlanSummary } from "../types";

const COMMAND_CHIPS = [
  { cmd: "cheaper", label: "Cheaper", msg: "Make this plan cheaper and lower the total cost" },
  { cmd: "add", label: "Add stop", msg: "Add a cafe or fun snack stop" },
  { cmd: "replace", label: "Replace", msg: "Replace the last stop with something else" },
  { cmd: "rainy-day", label: "Rainy-day", msg: "Switch to rainy-day indoor alternatives" },
  { cmd: "shorter", label: "Shorter", msg: "Make the itinerary shorter" },
  { cmd: "alternative", label: "Alternative", msg: "Give me an alternative option" },
  { cmd: "explain", label: "Explain", msg: "Explain the cost math and reasons" },
];

/** Safe JSX formatter for **bold** spans without dangerouslySetInnerHTML. */
function renderBoldText(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={idx} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function ChatPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [activePlanId, setActivePlanId] = useState<string>(searchParams.get("plan") || "");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.listPlans(false).then((list) => {
      setPlans(list);
      if (!activePlanId && list.length > 0) {
        setActivePlanId(list[0].id);
        setSearchParams({ plan: list[0].id }, { replace: true });
      }
    });
  }, []);

  useEffect(() => {
    if (!activePlanId) return;
    api.getPlan(activePlanId).then(setPlan).catch(() => setPlan(null));
    api.getChatMessages(activePlanId).then(setMessages).catch(() => setMessages([]));
  }, [activePlanId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendCommand = async (text: string, hint?: string) => {
    if (!activePlanId || !text.trim() || sending) return;
    setSending(true);
    setInput("");
    try {
      const res = await api.sendChatMessage(activePlanId, text.trim(), hint);
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      setPlan(res.updated_plan);
    } finally {
      setSending(false);
    }
  };

  const handleCreateStarter = async () => {
    setCreatingDemo(true);
    try {
      const p = await api.generatePlan({
        prompt: "I have ₹1,000, five hours and three friends. Plan something exciting in Pune.",
      });
      setPlans((prev) => [
        {
          id: p.id,
          title: p.title,
          city: p.city,
          budget_total_inr: p.budget_total_inr,
          group_size: p.group_size,
          duration_hours: p.duration_hours,
          computed_group_cost_inr: p.computed_group_cost_inr,
          computed_per_person_cost_inr: p.computed_per_person_cost_inr,
          item_count: p.items.length,
          generation_mode: p.generation_mode,
          is_saved: p.is_saved,
          rainy_day_mode: p.rainy_day_mode,
          share_token: p.share_token,
          created_at: p.created_at,
          updated_at: p.updated_at,
        },
        ...prev,
      ]);
      setActivePlanId(p.id);
      setSearchParams({ plan: p.id });
    } finally {
      setCreatingDemo(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider">Conversational Editor</p>
          <h1 className="text-2xl font-extrabold">Modify your plan by chatting</h1>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={activePlanId}
            onChange={(e) => {
              setActivePlanId(e.target.value);
              setSearchParams({ plan: e.target.value });
            }}
            className="px-3 py-2 rounded-xl surface-muted text-xs font-medium max-w-xs outline-none"
          >
            {plans.length === 0 && <option value="">No plans yet</option>}
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.city}: {p.title}
              </option>
            ))}
          </select>
          {plan && (
            <Link
              to={`/plans/${plan.id}`}
              className="px-3 py-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-semibold"
            >
              Full view
            </Link>
          )}
        </div>
      </div>

      {!activePlanId ? (
        <div className="surface-card rounded-3xl p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-[var(--accent)] mx-auto" />
          <h2 className="font-bold text-lg">Start with an itinerary first</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Generate a starter plan and test all 7 chat commands: cheaper, add, replace, rainy-day, shorter, alternative, explain.
          </p>
          <button
            type="button"
            onClick={handleCreateStarter}
            disabled={creatingDemo}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            {creatingDemo && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Pune ₹1,000 Starter Plan
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-3 gap-5">
          {/* Chat Panel */}
          <div className="lg:col-span-2 surface-card rounded-3xl flex flex-col h-[68vh] min-h-[460px] overflow-hidden">
            {/* Command Chips */}
            <div className="p-3 border-b border-[var(--border-subtle)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {COMMAND_CHIPS.map((c) => (
                <button
                  key={c.cmd}
                  type="button"
                  disabled={sending}
                  onClick={() => sendCommand(c.msg, c.cmd)}
                  className="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium surface-muted border border-[var(--border-subtle)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition disabled:opacity-40"
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {messages.length === 0 && (
                <div className="text-center py-8 text-sm text-[var(--text-muted)] space-y-2">
                  <Bot className="w-8 h-8 mx-auto text-[var(--accent)]" />
                  <p>Ask me to adjust your {plan?.city} plan using any command chip above or natural language.</p>
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  {m.role === "assistant" && (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                        : "surface-muted text-[var(--text-primary)]"
                    }`}
                  >
                    {m.command_detected && (
                      <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider opacity-70">
                        cmd: {m.command_detected}
                      </div>
                    )}
                    {renderBoldText(m.content)}
                    {m.role === "assistant" && m.tool_trace.length > 0 && (
                      <details className="mt-2 pt-2 border-t border-[var(--border-subtle)] text-[11px]">
                        <summary className="cursor-pointer inline-flex items-center gap-1 text-[var(--accent-text)] font-medium">
                          <Wrench className="w-3 h-3" /> {m.tool_trace.length} tool call(s) executed
                        </summary>
                        <ul className="mt-1.5 space-y-1 font-mono text-[10px] opacity-85">
                          {m.tool_trace.map((t, idx) => (
                            <li key={idx}>
                              • {t.tool}(): {t.result_summary} ({t.latency_ms}ms)
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                  {m.role === "user" && (
                    <div className="w-8 h-8 rounded-full surface-muted flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              ))}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendCommand(input);
              }}
              className="p-3 border-t border-[var(--border-subtle)] flex items-center gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type e.g. 'Make it cheaper' or 'Add a museum'..."
                className="flex-1 px-4 py-2.5 rounded-full surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center disabled:opacity-40 shrink-0"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </form>
          </div>

          {/* Live Plan Snapshot Sidebar */}
          <div className="surface-card rounded-3xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-base">Live Plan Snapshot</h2>
              <StatusBadge mode="python" compact />
            </div>
            {plan && (
              <>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl surface-muted">
                    <div className="text-[var(--text-muted)] flex items-center gap-1">
                      <IndianRupee className="w-3 h-3" /> Group
                    </div>
                    <div className="text-lg font-extrabold">₹{plan.computed_group_cost_inr}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">₹{plan.computed_per_person_cost_inr}/person</div>
                  </div>
                  <div className="p-3 rounded-xl surface-muted">
                    <div className="text-[var(--text-muted)] flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Time
                    </div>
                    <div className="text-lg font-extrabold">{plan.computed_total_minutes}m</div>
                    <div className="text-[10px] text-[var(--text-muted)]">{plan.duration_hours}h window</div>
                  </div>
                </div>

                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {plan.items.map((it, i) => (
                    <div key={`${it.activity_id}-${i}`} className="p-2.5 rounded-xl surface-muted text-xs">
                      <div className="flex justify-between gap-2 font-semibold">
                        <span className="truncate">
                          {i + 1}. {it.activity.name}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--accent-text)]">
                          {it.start_time}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        ₹{it.activity_cost_per_person_inr}/p · {it.duration_minutes}m ·{" "}
                        {it.activity.rainy_day_friendly ? "Indoor/rain-safe" : "Outdoor"}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
