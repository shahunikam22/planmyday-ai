import type {
  Activity,
  ActivitySearchResult,
  AuthResponse,
  CatalogMeta,
  ChatMessage,
  DashboardStats,
  GenAIStatus,
  Plan,
  PlanSummary,
  User,
} from "../types";

const TOKEN_KEY = "planmyday_jwt";
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail || data);
    } catch {
      // keep fallback
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; mode: string; gemini_model: string }>("/api/health"),

  // Auth
  signup: (payload: { email: string; full_name: string; password: string }) =>
    request<AuthResponse>("/api/auth/signup", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => request<{ message: string }>("/api/auth/logout", { method: "POST" }),
  me: () => request<User>("/api/auth/me"),
  requestPasswordReset: (email: string) =>
    request<{ message: string; dev_reset_token?: string; note?: string }>("/api/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  confirmPasswordReset: (token: string, new_password: string) =>
    request<{ message: string }>("/api/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password }),
    }),
  changePassword: (current_password: string, new_password: string) =>
    request<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Settings
  updatePreferences: (payload: Partial<User>) =>
    request<User>("/api/settings/preferences", { method: "PUT", body: JSON.stringify(payload) }),
  dashboardStats: () => request<DashboardStats>("/api/settings/dashboard-stats"),

  // Activities
  catalogMeta: () => request<CatalogMeta>("/api/activities/meta"),
  listActivities: (params: { city?: string; category?: string; rainy_only?: boolean; max_cost_inr?: number; q?: string }) => {
    const qs = new URLSearchParams();
    if (params.city && params.city !== "All") qs.set("city", params.city);
    if (params.category && params.category !== "All") qs.set("category", params.category);
    if (params.rainy_only) qs.set("rainy_only", "true");
    if (params.max_cost_inr !== undefined) qs.set("max_cost_inr", String(params.max_cost_inr));
    if (params.q) qs.set("q", params.q);
    return request<Activity[]>(`/api/activities?${qs.toString()}`);
  },
  semanticSearchActivities: (params: { q: string; city?: string; rainy_only?: boolean; top_k?: number }) => {
    const qs = new URLSearchParams({ q: params.q, top_k: String(params.top_k ?? 12) });
    if (params.city && params.city !== "All") qs.set("city", params.city);
    if (params.rainy_only) qs.set("rainy_only", "true");
    return request<ActivitySearchResult[]>(`/api/activities/semantic-search?${qs.toString()}`);
  },

  // Plans
  generatePlan: (payload: {
    prompt?: string;
    city?: string;
    budget_total_inr?: number;
    group_size?: number;
    duration_hours?: number;
    start_time_hhmm?: string;
    interests?: string[];
    pace?: "relaxed" | "balanced" | "packed";
    rainy_day_mode?: boolean;
  }) => request<Plan>("/api/plans/generate", { method: "POST", body: JSON.stringify(payload) }),
  listPlans: (savedOnly = false) => request<PlanSummary[]>(`/api/plans?saved_only=${savedOnly}`),
  getPlan: (id: string) => request<Plan>(`/api/plans/${id}`),
  getSharedPlan: (token: string) => request<Plan>(`/api/plans/shared/${token}`),
  updatePlan: (
    id: string,
    payload: {
      title?: string;
      summary?: string;
      start_time_hhmm?: string;
      budget_total_inr?: number;
      group_size?: number;
      duration_hours?: number;
      rainy_day_mode?: boolean;
      is_saved?: boolean;
      items?: { activity_id: string; custom_note?: string; duration_minutes?: number }[];
    }
  ) => request<Plan>(`/api/plans/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  toggleSavePlan: (id: string) => request<Plan>(`/api/plans/${id}/save`, { method: "POST" }),
  sharePlan: (id: string) =>
    request<{ plan_id: string; share_token: string; share_path: string }>(`/api/plans/${id}/share`, {
      method: "POST",
    }),
  deletePlan: (id: string) => request<{ deleted: boolean }>(`/api/plans/${id}`, { method: "DELETE" }),

  // Chat
  getChatMessages: (planId: string) => request<ChatMessage[]>(`/api/chat/${planId}/messages`),
  sendChatMessage: (planId: string, message: string, commandHint?: string) =>
    request<{
      user_message: ChatMessage;
      assistant_message: ChatMessage;
      updated_plan: Plan;
      command_executed: string;
    }>(`/api/chat/${planId}/message`, {
      method: "POST",
      body: JSON.stringify({ message, command_hint: commandHint }),
    }),

  // GenAI Lab
  genaiStatus: () => request<GenAIStatus>("/api/genai/status"),
  loadNeuralModels: () => request<Record<string, unknown>>("/api/genai/load-neural", { method: "POST" }),
  promptTemplates: () =>
    request<{
      templates: { id: string; name: string; version: string; purpose: string; system: string; user_template: string }[];
    }>("/api/genai/templates"),
  testStructuredOutput: (prompt: string) =>
    request<{
      mode: string;
      error: string | null;
      rendered_prompt: string;
      pydantic_schema: string;
      validated_json: Record<string, unknown>;
      latency_ms: number;
    }>("/api/genai/structured-output", { method: "POST", body: JSON.stringify({ prompt }) }),
  runSampling: (payload: {
    prompt: string;
    temperature: number;
    top_k: number;
    top_p: number;
    max_new_tokens?: number;
    num_samples?: number;
    seed?: number;
  }) =>
    request<{
      mode: string;
      is_neural: boolean;
      model_name: string;
      prompt: string;
      parameters: Record<string, number>;
      next_token_distribution: {
        token: string;
        raw_prob: number;
        temp_prob: number;
        final_prob: number;
        kept_by_top_k: boolean;
        kept_by_top_p: boolean;
      }[];
      samples: { sample_index: number; continuation: string; full_text: string }[];
      explanation: string;
      latency_ms: number;
    }>("/api/genai/sampling", { method: "POST", body: JSON.stringify(payload) }),
  classifyText: (text: string, candidate_labels?: string[]) =>
    request<{
      text: string;
      mode: string;
      is_neural: boolean;
      model_name: string;
      predictions: { label: string; score: number }[];
      top_labels: string[];
    }>("/api/genai/classify", { method: "POST", body: JSON.stringify({ text, candidate_labels }) }),
  vectorSearch: (payload: { query: string; city?: string; top_k?: number; ef_search?: number }) =>
    request<{
      query: string;
      search_method: string;
      embedding_mode: string;
      ef_search: number;
      ann_latency_ms: number;
      results: {
        source_id: string;
        doc_type: string;
        title: string;
        city: string;
        category: string;
        similarity_score: number;
        rank: number;
        snippet: string;
        source_label: string;
      }[];
      exact_comparison?: {
        exact_method: string;
        exact_latency_ms: number;
        recall_at_k: number;
        overlap_count: number;
        exact_results: { source_id: string; title: string; similarity_score: number; rank: number }[];
      };
    }>("/api/genai/vector-search", { method: "POST", body: JSON.stringify(payload) }),
  ragQuery: (payload: { question: string; city?: string; top_k?: number }) =>
    request<{
      question: string;
      answer: string;
      mode: string;
      prompt_template: string;
      search_method: string;
      embedding_mode: string;
      ann_latency_ms: number;
      latency_ms: number;
      sources: {
        source_id: string;
        doc_type: string;
        title: string;
        city: string;
        source_label: string;
        snippet: string;
        similarity_score: number;
      }[];
    }>("/api/genai/rag", { method: "POST", body: JSON.stringify(payload) }),
  runAgent: (prompt: string, city?: string) =>
    request<{
      mode: string;
      model_used: string;
      prompt: string;
      final_answer: string;
      tool_trace: { tool: string; args: Record<string, unknown>; latency_ms: number; result_summary: string }[];
      allowed_tools: string[];
      latency_ms: number;
    }>("/api/genai/agent", { method: "POST", body: JSON.stringify({ prompt, city }) }),
  genaiLogs: () =>
    request<
      {
        id: string;
        feature: string;
        mode: string;
        model_name: string;
        input_summary: string;
        output_summary: Record<string, unknown>;
        latency_ms: number;
        created_at: string;
      }[]
    >("/api/genai/logs"),
};
