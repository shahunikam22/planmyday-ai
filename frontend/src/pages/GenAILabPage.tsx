import { useEffect, useState } from "react";
import {
  BookOpen,
  Braces,
  Cpu,
  Database,
  Flame,
  Loader2,
  Play,
  Sliders,
  Wrench,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { CITIES, type GenAIStatus } from "../types";

type TabKey = "prompts" | "sampling" | "classify" | "vector" | "rag" | "agent";

const TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "prompts", label: "Prompts & JSON", icon: Braces },
  { key: "sampling", label: "Temp / Top-K / P", icon: Sliders },
  { key: "classify", label: "HF Classification", icon: Cpu },
  { key: "vector", label: "FAISS ANN Search", icon: Database },
  { key: "rag", label: "RAG + Sources", icon: BookOpen },
  { key: "agent", label: "8-Tool Agent", icon: Wrench },
];

export function GenAILabPage() {
  const [tab, setTab] = useState<TabKey>("prompts");
  const [status, setStatus] = useState<GenAIStatus | null>(null);
  const [loadingNeural, setLoadingNeural] = useState(false);

  // Prompts & Structured JSON
  const [templates, setTemplates] = useState<
    { id: string; name: string; version: string; purpose: string; system: string; user_template: string }[]
  >([]);
  const [soPrompt, setSoPrompt] = useState("I have ₹1,000, five hours and three friends. Plan something exciting in Pune.");
  const [soResult, setSoResult] = useState<Record<string, unknown> | null>(null);
  const [soBusy, setSoBusy] = useState(false);

  // Sampling Lab
  const [smpPrompt, setSmpPrompt] = useState("On a rainy afternoon in Pune with friends, we should visit");
  const [temperature, setTemperature] = useState(0.8);
  const [topK, setTopK] = useState(12);
  const [topP, setTopP] = useState(0.9);
  const [smpSeed, setSmpSeed] = useState(42);
  const [smpResult, setSmpResult] = useState<{
    mode: string;
    is_neural: boolean;
    model_name: string;
    next_token_distribution: {
      token: string;
      raw_prob: number;
      temp_prob: number;
      final_prob: number;
      kept_by_top_k: boolean;
      kept_by_top_p: boolean;
    }[];
    samples: { sample_index: number; continuation: string }[];
    explanation: string;
    latency_ms: number;
  } | null>(null);
  const [smpBusy, setSmpBusy] = useState(false);

  // Classification
  const [clsText, setClsText] = useState("Indoor board games, cold coffee and science museum with college friends");
  const [clsResult, setClsResult] = useState<{
    mode: string;
    is_neural: boolean;
    model_name: string;
    predictions: { label: string; score: number }[];
    top_labels: string[];
  } | null>(null);
  const [clsBusy, setClsBusy] = useState(false);

  // Vector Search ANN vs Exact
  const [vsQuery, setVsQuery] = useState("quiet rainy indoor heritage museum Pune");
  const [vsCity, setVsCity] = useState("All");
  const [efSearch, setEfSearch] = useState(32);
  const [vsResult, setVsResult] = useState<{
    search_method: string;
    embedding_mode: string;
    ann_latency_ms: number;
    results: { source_id: string; doc_type: string; title: string; city: string; similarity_score: number; rank: number }[];
    exact_comparison?: { exact_latency_ms: number; recall_at_k: number; overlap_count: number };
  } | null>(null);
  const [vsBusy, setVsBusy] = useState(false);

  // RAG
  const [ragQ, setRagQ] = useState("How should I stretch ₹1,000 for 4 friends in Pune?");
  const [ragCity, setRagCity] = useState("Pune");
  const [ragResult, setRagResult] = useState<{
    answer: string;
    mode: string;
    prompt_template: string;
    search_method: string;
    embedding_mode: string;
    latency_ms: number;
    sources: { source_id: string; title: string; source_label: string; snippet: string; similarity_score: number }[];
  } | null>(null);
  const [ragBusy, setRagBusy] = useState(false);

  // Agent
  const [agPrompt, setAgPrompt] = useState("Plan a rainy-day budget outing in Pune for 4 students");
  const [agCity, setAgCity] = useState("Pune");
  const [agResult, setAgResult] = useState<{
    mode: string;
    model_used: string;
    final_answer: string;
    tool_trace: { tool: string; args: Record<string, unknown>; latency_ms: number; result_summary: string }[];
    allowed_tools: string[];
    latency_ms: number;
  } | null>(null);
  const [agBusy, setAgBusy] = useState(false);

  const refreshStatus = () => api.genaiStatus().then(setStatus).catch(() => {});

  useEffect(() => {
    refreshStatus();
    api.promptTemplates().then((r) => setTemplates(r.templates)).catch(() => {});
  }, []);

  const handleLoadNeural = async () => {
    setLoadingNeural(true);
    try {
      await api.loadNeuralModels();
      await refreshStatus();
    } finally {
      setLoadingNeural(false);
    }
  };

  const runStructured = async () => {
    setSoBusy(true);
    try {
      const r = await api.testStructuredOutput(soPrompt);
      setSoResult(r as unknown as Record<string, unknown>);
    } finally {
      setSoBusy(false);
    }
  };

  const runSampling = async () => {
    setSmpBusy(true);
    try {
      setSmpResult(
        await api.runSampling({
          prompt: smpPrompt,
          temperature,
          top_k: topK,
          top_p: topP,
          seed: smpSeed,
        })
      );
    } finally {
      setSmpBusy(false);
    }
  };

  const runClassify = async () => {
    setClsBusy(true);
    try {
      setClsResult(await api.classifyText(clsText));
    } finally {
      setClsBusy(false);
    }
  };

  const runVector = async () => {
    setVsBusy(true);
    try {
      setVsResult(await api.vectorSearch({ query: vsQuery, city: vsCity, top_k: 6, ef_search: efSearch }));
    } finally {
      setVsBusy(false);
    }
  };

  const runRag = async () => {
    setRagBusy(true);
    try {
      setRagResult(await api.ragQuery({ question: ragQ, city: ragCity, top_k: 5 }));
    } finally {
      setRagBusy(false);
    }
  };

  const runAgent = async () => {
    setAgBusy(true);
    try {
      setAgResult(await api.runAgent(agPrompt, agCity));
    } finally {
      setAgBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--accent-text)] uppercase tracking-wider mb-1">
            Workshop Interactive Lab
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold">GenAI Concepts Playground</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
            Every GenAI concept actually executes in Python. Neural Hugging Face models are optional via{" "}
            <code className="px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)] text-xs">requirements-ml.txt</code>;
            when absent, honest labelled fallbacks run the exact same pipeline and math.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadNeural}
          disabled={loadingNeural}
          className="px-4 py-2 rounded-xl surface-card text-xs font-semibold inline-flex items-center gap-2 hover:border-[var(--accent)] disabled:opacity-50 shrink-0"
        >
          {loadingNeural ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flame className="w-3.5 h-3.5 text-[var(--accent)]" />}
          {loadingNeural ? "Loading HF Neural Models..." : "Try Loading HF Neural Models"}
        </button>
      </div>

      {/* Live Status Strip */}
      {status && (
        <div className="flex flex-wrap gap-2">
          <StatusBadge
            mode={status.gemini.has_api_key ? "live-gemini" : "demo"}
            label={`Gemini: ${status.gemini.has_api_key ? status.gemini.configured_model : "Demo Mode"}`}
            compact
          />
          <StatusBadge
            mode={status.embeddings.is_neural ? "neural" : "sample"}
            label={`Embeddings: ${status.embeddings.is_neural ? "MiniLM-L6-v2" : "384d Hashed Fallback"}`}
            compact
          />
          <StatusBadge
            mode={status.classifier.is_neural ? "neural" : "sample"}
            label={`Classifier: ${status.classifier.is_neural ? "DeBERTa-v3" : "Cosine Fallback"}`}
            compact
          />
          <StatusBadge
            mode={status.sampling.is_neural ? "neural" : "sample"}
            label={`Sampling LM: ${status.sampling.is_neural ? "distilgpt2" : "Corpus Bigram Math"}`}
            compact
          />
          <StatusBadge
            mode="python"
            label={`FAISS HNSW · ${status.vector_store.ntotal} vectors`}
            compact
          />
        </div>
      )}

      {/* Tab Bar */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`shrink-0 px-3.5 py-2 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 border transition ${
              tab === key
                ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent-text)]"
                : "surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Prompt Templates & Structured JSON */}
      {tab === "prompts" && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="surface-card rounded-3xl p-5 space-y-4">
            <h2 className="font-bold text-base">Structured JSON Output (Pydantic Validated)</h2>
            <textarea
              rows={3}
              value={soPrompt}
              onChange={(e) => setSoPrompt(e.target.value)}
              className="w-full p-3.5 rounded-2xl surface-muted text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
            />
            <button
              type="button"
              onClick={runStructured}
              disabled={soBusy}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {soBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Parse &amp; Validate with Pydantic
            </button>
            {soResult && (
              <div className="space-y-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  Mode: <b>{String(soResult.mode)}</b> · Schema: <b>StructuredPlanIntent</b> ·{" "}
                  {String(soResult.latency_ms)} ms
                </div>
                <pre className="p-3.5 rounded-2xl surface-muted text-xs font-mono overflow-x-auto">
                  {JSON.stringify(soResult.validated_json, null, 2)}
                </pre>
              </div>
            )}
          </div>

          <div className="surface-card rounded-3xl p-5 space-y-3 max-h-[520px] overflow-y-auto">
            <h2 className="font-bold text-base">Prompt Templates ({templates.length})</h2>
            {templates.map((t) => (
              <details key={t.id} className="p-3 rounded-2xl surface-muted text-xs">
                <summary className="font-semibold cursor-pointer">
                  {t.name} <span className="font-mono text-[10px] text-[var(--text-muted)]">v{t.version}</span>
                </summary>
                <p className="text-[var(--text-secondary)] mt-1.5">{t.purpose}</p>
                <div className="mt-2 font-semibold text-[11px]">System instruction:</div>
                <pre className="mt-1 p-2 rounded-lg bg-black/5 dark:bg-white/5 whitespace-pre-wrap font-mono text-[11px]">
                  {t.system}
                </pre>
                <div className="mt-2 font-semibold text-[11px]">User template:</div>
                <pre className="mt-1 p-2 rounded-lg bg-black/5 dark:bg-white/5 whitespace-pre-wrap font-mono text-[11px]">
                  {t.user_template}
                </pre>
              </details>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Temperature / Top-K / Top-P Sampling */}
      {tab === "sampling" && (
        <div className="space-y-5">
          <div className="surface-muted rounded-2xl p-4 text-xs text-[var(--text-secondary)]">
            <b>Why local model?</b>{" "}
            {status?.sampling.gemini_note ||
              "Official Gemini docs confirm gemini-3.5-flash-lite ignores custom temperature, top_k, and top_p."}
            <br />
            <span className="text-[var(--text-muted)]">{status?.sampling.note}</span>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            <div className="surface-card rounded-3xl p-5 space-y-4">
              <div>
                <label className="text-xs font-semibold">Prompt Prefix</label>
                <textarea
                  rows={2}
                  value={smpPrompt}
                  onChange={(e) => setSmpPrompt(e.target.value)}
                  className="mt-1 w-full p-3 rounded-xl surface-muted text-sm outline-none"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>Temperature (T)</span>
                  <span className="font-mono text-[var(--accent-text)]">{temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={2.0}
                  step={0.05}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-full accent-amber-500 mt-1"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>Top-K</span>
                  <span className="font-mono text-[var(--accent-text)]">{topK}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={35}
                  step={1}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="w-full accent-amber-500 mt-1"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>Top-P (Nucleus)</span>
                  <span className="font-mono text-[var(--accent-text)]">{topP.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={topP}
                  onChange={(e) => setTopP(Number(e.target.value))}
                  className="w-full accent-amber-500 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold">Seed</label>
                <input
                  type="number"
                  value={smpSeed}
                  onChange={(e) => setSmpSeed(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl surface-muted text-sm outline-none"
                />
              </div>

              <button
                type="button"
                onClick={runSampling}
                disabled={smpBusy}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {smpBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Run Sampling Experiment
              </button>
            </div>

            <div className="lg:col-span-2 space-y-5">
              <div className="surface-card rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-bold text-sm">Next-Token Probability Distribution (After Temp + Top-K + Top-P)</h3>
                  {smpResult && (
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      {smpResult.model_name} · {smpResult.latency_ms}ms
                    </span>
                  )}
                </div>
                {!smpResult ? (
                  <p className="text-xs text-[var(--text-muted)] py-10 text-center">
                    Click &quot;Run Sampling Experiment&quot; to visualize token logits before and after masking.
                  </p>
                ) : (
                  <>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={smpResult.next_token_distribution.slice(0, 12)}>
                          <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                          <XAxis dataKey="token" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="final_prob" name="Final Sampled Prob" radius={[6, 6, 0, 0]}>
                            {smpResult.next_token_distribution.slice(0, 12).map((d, i) => (
                              <Cell key={i} fill={d.kept_by_top_p ? "#e58e26" : "#94a3b8"} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-2">{smpResult.explanation}</p>
                  </>
                )}
              </div>

              {smpResult && (
                <div className="surface-card rounded-3xl p-5 space-y-2.5">
                  <h3 className="font-bold text-sm">Generated Continuations ({smpResult.samples.length} seeded runs)</h3>
                  {smpResult.samples.map((s) => (
                    <div key={s.sample_index} className="p-3 rounded-xl surface-muted text-xs">
                      <span className="font-mono text-[var(--accent-text)] mr-2">#{s.sample_index}</span>
                      <span className="text-[var(--text-muted)]">{smpPrompt}</span>{" "}
                      <span className="font-semibold text-[var(--text-primary)]">{s.continuation}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: HF Zero-Shot Classification */}
      {tab === "classify" && (
        <div className="surface-card rounded-3xl p-6 space-y-5">
          <div className="space-y-2">
            <h2 className="font-bold text-base">Zero-Shot Activity &amp; Intent Classification</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Configured Hugging Face model: <code>{status?.classifier.configured_hf_model}</code> (Active:{" "}
              <b>{status?.classifier.model_name}</b>).
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              value={clsText}
              onChange={(e) => setClsText(e.target.value)}
              className="flex-1 px-4 py-2.5 rounded-2xl surface-muted text-sm outline-none"
            />
            <button
              type="button"
              onClick={runClassify}
              disabled={clsBusy}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              {clsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Classify
            </button>
          </div>

          {clsResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge mode={clsResult.is_neural ? "neural" : "sample"} label={clsResult.model_name} compact />
                <span>
                  Top labels: <b>{clsResult.top_labels.join(", ")}</b>
                </span>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={clsResult.predictions} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.18} />
                    <XAxis type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="label" type="category" width={95} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="score" fill="#e58e26" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FAISS HNSW ANN vs Exact */}
      {tab === "vector" && (
        <div className="space-y-5">
          <div className="surface-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base">FAISS Approximate Nearest-Neighbour (IndexHNSWFlat)</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Compare HNSW graph search against brute-force <code>IndexFlatIP</code> across{" "}
                  <b>{status?.vector_store.ntotal ?? 82}</b> vectors ({status?.vector_store.dimension ?? 384}-d).
                </p>
              </div>
              <span className="font-mono text-[11px] px-2.5 py-1 rounded-full surface-muted">
                M={status?.vector_store.hnsw_m ?? 32} · efConstruction={status?.vector_store.ef_construction ?? 64}
              </span>
            </div>

            <div className="grid sm:grid-cols-4 gap-3">
              <input
                value={vsQuery}
                onChange={(e) => setVsQuery(e.target.value)}
                className="sm:col-span-2 px-3.5 py-2 rounded-xl surface-muted text-sm outline-none"
              />
              <select
                value={vsCity}
                onChange={(e) => setVsCity(e.target.value)}
                className="px-3 py-2 rounded-xl surface-muted text-sm outline-none"
              >
                <option value="All">All Cities</option>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={runVector}
                disabled={vsBusy}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                {vsBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Search ANN
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold">efSearch: {efSearch}</span>
              <input
                type="range"
                min={8}
                max={128}
                step={8}
                value={efSearch}
                onChange={(e) => setEfSearch(Number(e.target.value))}
                className="flex-1 max-w-xs accent-amber-500"
              />
            </div>

            {vsResult && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl surface-muted">
                    <div className="text-[var(--text-muted)]">ANN Latency</div>
                    <div className="font-bold text-base">{vsResult.ann_latency_ms} ms</div>
                  </div>
                  <div className="p-3 rounded-xl surface-muted">
                    <div className="text-[var(--text-muted)]">Exact Latency</div>
                    <div className="font-bold text-base">{vsResult.exact_comparison?.exact_latency_ms ?? 0} ms</div>
                  </div>
                  <div className="p-3 rounded-xl surface-muted">
                    <div className="text-[var(--text-muted)]">Recall@6 vs Exact</div>
                    <div className="font-bold text-base text-emerald-600 dark:text-emerald-400">
                      {Math.round((vsResult.exact_comparison?.recall_at_k ?? 1) * 100)}%
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {vsResult.results.map((r) => (
                    <div key={r.source_id} className="p-3 rounded-xl surface-muted flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">
                          #{r.rank} {r.title}
                        </div>
                        <div className="text-[var(--text-muted)] text-[11px]">
                          [{r.source_id}] · {r.doc_type} · {r.city}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-[var(--accent-text)] shrink-0">
                        cos {r.similarity_score.toFixed(4)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: RAG with Sources */}
      {tab === "rag" && (
        <div className="surface-card rounded-3xl p-6 space-y-5">
          <div>
            <h2 className="font-bold text-base">Cited RAG (Retrieval-Augmented Generation)</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Retrieves relevant chunks from the 64 activities + 18 city guides and cites every claim with <code>[source_id]</code>.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              value={ragQ}
              onChange={(e) => setRagQ(e.target.value)}
              className="flex-1 px-4 py-2.5 rounded-2xl surface-muted text-sm outline-none"
            />
            <select
              value={ragCity}
              onChange={(e) => setRagCity(e.target.value)}
              className="px-3 py-2.5 rounded-2xl surface-muted text-sm outline-none"
            >
              <option value="All">All Cities</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={runRag}
              disabled={ragBusy}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              {ragBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Ask RAG
            </button>
          </div>

          {ragResult && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl surface-muted space-y-2">
                <div className="flex flex-wrap gap-2 text-[11px] text-[var(--text-muted)]">
                  <StatusBadge mode={ragResult.mode === "live-gemini" ? "live-gemini" : "demo"} compact />
                  <span>{ragResult.search_method}</span>
                  <span>{ragResult.latency_ms} ms</span>
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{ragResult.answer}</p>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-xs uppercase tracking-wider text-[var(--text-muted)]">
                  Retrieved Sources ({ragResult.sources.length})
                </h3>
                {ragResult.sources.map((s) => (
                  <div key={s.source_id} className="p-3 rounded-xl surface-muted text-xs space-y-1">
                    <div className="flex justify-between gap-2 font-semibold">
                      <span>
                        [{s.source_id}] {s.title}
                      </span>
                      <span className="font-mono text-[var(--accent-text)]">sim {s.similarity_score.toFixed(3)}</span>
                    </div>
                    <p className="text-[var(--text-secondary)]">{s.snippet}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">{s.source_label}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: Fixed 8-Tool Agent */}
      {tab === "agent" && (
        <div className="space-y-5">
          <div className="surface-card rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-base">Fixed-Tool Function-Calling Agent (8 Allowed Tools)</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(status?.agent_tools ?? []).map((t) => (
                <div key={t.name} className="p-2.5 rounded-xl surface-muted text-[11px]">
                  <div className="font-mono font-bold text-[var(--accent-text)]">{t.name}</div>
                  <div className="text-[var(--text-muted)] mt-0.5">{t.desc}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <input
                value={agPrompt}
                onChange={(e) => setAgPrompt(e.target.value)}
                className="flex-1 px-4 py-2.5 rounded-2xl surface-muted text-sm outline-none"
              />
              <select
                value={agCity}
                onChange={(e) => setAgCity(e.target.value)}
                className="px-3 py-2.5 rounded-2xl surface-muted text-sm outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={runAgent}
                disabled={agBusy}
                className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {agBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                Run Agent
              </button>
            </div>

            {agResult && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl surface-muted text-sm whitespace-pre-wrap leading-relaxed">
                  <div className="mb-2 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <StatusBadge mode={agResult.mode.includes("gemini") ? "live-gemini" : "demo"} label={agResult.mode} compact />
                    <span>{agResult.latency_ms} ms</span>
                  </div>
                  {agResult.final_answer}
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-[var(--text-muted)]">
                    Execution Trace ({agResult.tool_trace.length} tool calls)
                  </h3>
                  {agResult.tool_trace.map((step, i) => (
                    <div key={i} className="p-3 rounded-xl surface-muted text-xs">
                      <div className="flex justify-between font-mono font-semibold text-[var(--accent-text)]">
                        <span>
                          #{i + 1} {step.tool}()
                        </span>
                        <span className="text-[var(--text-muted)]">{step.latency_ms} ms</span>
                      </div>
                      <p className="text-[var(--text-secondary)] mt-1">{step.result_summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
