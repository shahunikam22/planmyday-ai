export interface User {
  id: string;
  email: string;
  full_name: string;
  default_city: string;
  default_budget_inr: number;
  default_group_size: number;
  default_duration_hours: number;
  preferred_pace: "relaxed" | "balanced" | "packed";
  preferred_interests: string[];
  theme: "light" | "dark";
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: User;
}

export interface Activity {
  id: string;
  slug: string;
  name: string;
  city: string;
  area: string;
  category: string;
  description: string;
  highlights: string[];
  tags: string[];
  estimated_cost_per_person_inr: number;
  estimated_group_fee_inr: number;
  duration_minutes: number;
  best_time_of_day: string;
  suggested_window_note: string;
  is_indoor: boolean;
  rainy_day_friendly: boolean;
  energy_level: string;
  group_min: number;
  group_max: number;
  transit_hub_zone: string;
  is_sample_data: boolean;
  price_source_label: string;
  image_path: string;
}

export interface ActivitySearchResult {
  activity: Activity;
  similarity_score: number;
  rank: number;
  search_method: string;
}

export interface CatalogMeta {
  total_activities: number;
  is_sample_data: boolean;
  disclaimer: string;
  cities: {
    city: string;
    count: number;
    min_cost_inr: number;
    max_cost_inr: number;
    indoor_count: number;
    image_path: string;
  }[];
  categories: { name: string; count: number }[];
}

export interface PlanAlternative {
  id: string;
  name: string;
  area: string;
  category: string;
  estimated_cost_per_person_inr: number;
  estimated_group_cost_inr: number;
  duration_minutes: number;
  rainy_day_friendly: boolean;
  similarity_score: number;
}

export interface PlanItem {
  id: string;
  activity_id: string;
  position: number;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  travel_minutes_from_prev: number;
  travel_cost_group_inr: number;
  activity_cost_per_person_inr: number;
  activity_cost_group_inr: number;
  reason: string;
  alternatives: PlanAlternative[];
  custom_note: string;
  activity: Activity;
}

export interface ValidationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface ToolTraceStep {
  tool: string;
  args: Record<string, unknown>;
  latency_ms: number;
  result_summary: string;
  result_preview?: unknown;
}

export interface RagSource {
  source_id: string;
  doc_type: string;
  title: string;
  city: string;
  source_label: string;
  snippet: string;
  similarity_score: number;
  is_sample_data: boolean;
}

export interface Plan {
  id: string;
  user_id: string | null;
  title: string;
  summary: string;
  original_prompt: string;
  city: string;
  budget_total_inr: number;
  group_size: number;
  duration_hours: number;
  start_time_hhmm: string;
  interests: string[];
  pace: string;
  rainy_day_mode: boolean;
  computed_group_cost_inr: number;
  computed_per_person_cost_inr: number;
  computed_transit_buffer_inr: number;
  computed_remaining_inr: number;
  computed_total_minutes: number;
  validation: {
    valid: boolean;
    checks: ValidationCheck[];
    warnings: string[];
    computed_by: string;
  };
  weather: {
    city?: string;
    source?: string;
    is_live?: boolean;
    temperature_c?: number | null;
    precipitation_mm?: number | null;
    wind_kmh?: number | null;
    condition?: string;
    rainy_advisory?: boolean;
    note?: string;
  };
  generation_mode: string;
  model_used: string;
  intent_classification: {
    mode?: string;
    is_neural?: boolean;
    model_name?: string;
    predictions?: { label: string; score: number }[];
    top_labels?: string[];
  };
  rag_sources: RagSource[];
  agent_trace: ToolTraceStep[];
  structured_intent: Record<string, unknown>;
  prompt_template_used: string;
  is_saved: boolean;
  share_token: string | null;
  created_at: string;
  updated_at: string;
  items: PlanItem[];
}

export interface PlanSummary {
  id: string;
  title: string;
  city: string;
  budget_total_inr: number;
  group_size: number;
  duration_hours: number;
  computed_group_cost_inr: number;
  computed_per_person_cost_inr: number;
  item_count: number;
  generation_mode: string;
  is_saved: boolean;
  rainy_day_mode: boolean;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  plan_id: string;
  role: "user" | "assistant";
  command_detected: string;
  content: string;
  tool_trace: ToolTraceStep[];
  rag_sources: RagSource[];
  generation_mode: string;
  created_at: string;
}

export interface DashboardStats {
  total_plans: number;
  saved_plans: number;
  shared_plans: number;
  total_sample_activities: number;
  total_budget_planned_inr: number;
  genai_runs_logged: number;
}

export interface GenAIStatus {
  gemini: {
    mode: string;
    has_api_key: boolean;
    configured_model: string;
    supports_sampling_params: boolean;
    sdk: string;
    note: string;
  };
  embeddings: {
    mode: string;
    is_neural: boolean;
    model_name: string;
    configured_hf_model: string;
    dimension: number;
    note: string;
    load_error: string | null;
  };
  classifier: {
    mode: string;
    is_neural: boolean;
    model_name: string;
    configured_hf_model: string;
    note: string;
    load_error: string | null;
  };
  sampling: {
    mode: string;
    is_neural: boolean;
    model_name: string;
    configured_hf_model: string;
    gemini_note: string;
    note: string;
    load_error: string | null;
  };
  vector_store: {
    library: string;
    ann_index_type: string;
    exact_index_type: string;
    metric: string;
    hnsw_m: number;
    ef_construction: number;
    dimension: number;
    ntotal: number;
    activity_vectors: number;
    knowledge_vectors: number;
    embedding_mode: string;
    persisted_index_exists: boolean;
  };
  agent_tools: { name: string; desc: string }[];
  default_labels: string[];
}

export const CITIES = ["Pune", "Mumbai", "Bengaluru", "Delhi", "Jaipur", "Hyderabad", "Goa"] as const;

export const INTERESTS = [
  "heritage",
  "food",
  "nature",
  "cafes",
  "art",
  "shopping",
  "adventure",
  "wellness",
  "entertainment",
  "science",
] as const;

export const CITY_BLURBS: Record<string, string> = {
  Pune: "Historic Maratha lanes, leafy college cafés, monsoon-friendly museums, and hilltop sunset overlooks.",
  Mumbai: "Seafront promenades, vintage Irani cafés, Kala Ghoda art galleries, and breezy coastal street walks.",
  Bengaluru: "Sunlit botanical gardens, filter-coffee tiffin spots, hands-on science museums, and indie bookshop cafés.",
  Delhi: "Grand garden domes, covered colonnade cafés, regional food hubs, and tranquil heritage circuits.",
  Jaipur: "Pastel sandstone arches, astronomical wonders, folk art galleries, and pocket-friendly bazaar bites.",
  Hyderabad: "Mirror-calm lake sunsets, science planetariums, Old City chai stops, and classic shared biryani meals.",
  Goa: "Golden-hour beaches, pastel Fontainhas lanes, Old Goa heritage, coastal cafés, and monsoon-safe museums.",
};
