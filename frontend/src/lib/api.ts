import { Platform } from "react-native";
import Constants from "expo-constants";
import { showPremiumPrompt } from "./premium";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { getToken } from "./tokenStorage";
import { showToast } from "./toast";
import { forPerson } from "./healthPerson";

const BASE_URL = "https://hymn-production-4828.up.railway.app";

export type ApiError = { status: number; message: string };

// Correction 4B — allocation idempotency key generator.
//
// Produces a non-secret identifier that is stable within a single
// submission attempt but reliably unique across sessions and rapid
// retries. Combines wall clock, an in-memory counter that survives
// hot reload for the current bundle, and Math.random() so callers
// never need a dependency to guarantee uniqueness.
//
// Layout: `alloc-<base36 timestamp>-<base36 counter>-<base36 random>`
// Length is comfortably inside the backend's 16..128 window.
let __allocIdemCounter = 0;
export function createAllocationIdempotencyKey(): string {
  __allocIdemCounter = (__allocIdemCounter + 1) >>> 0;
  const ts = Date.now().toString(36);
  const counter = __allocIdemCounter.toString(36).padStart(4, "0");
  const rand = Math.floor(Math.random() * 0xFFFFFFFF).toString(36).padStart(6, "0");
  const rand2 = Math.floor(Math.random() * 0xFFFFFFFF).toString(36).padStart(6, "0");
  return `alloc-${ts}-${counter}-${rand}${rand2}`;
}

/** Recurrence cadence vocabulary — shared with `backend/recurrence.py`. */
export type RecurrenceCadence =
  | "daily"
  | "alternate_day"
  | "weekly"
  | "fortnightly"
  | "monthly"
  | "quarterly"
  | "half_yearly"
  | "yearly";

/** Extended cadence enum for goal-level check-in scheduling. Adds `manual`. */
export type CheckinCadence = RecurrenceCadence | "manual" | "";

/**
 * Task recurrence configuration. Matches the backend `TaskRecurrenceSpec`
 * one-to-one. `series_id` is server-owned — clients read it, never set it.
 */
export type RecurrenceSpec = {
  cadence: RecurrenceCadence;
  anchor_date: string;                       // YYYY-MM-DD
  end_type?: "never" | "until" | "count";
  end_date?: string | null;                  // when end_type === "until"
  occurrences_remaining?: number | null;     // when end_type === "count"
  series_id?: string | null;
  pre_generate_count?: number;               // 0..12 upfront materialisation
};

/**
 * Behavioural calibration profile returned by `GET /api/finance/calibration`.
 * Mirrors `backend/calibration.py::compute_profile` one-to-one so the UI can
 * render it without extra reshaping.
 */
export type CalibrationBucket = {
  value: string;
  count: number;
  vindicated: number;
  regretted: number;
  vindicated_ratio: number | null;
  softens: boolean;
};

export type CalibrationProfile = {
  total: number;
  by_classification: Record<string, number>;
  by_priority: CalibrationBucket[];
  by_domain: CalibrationBucket[];
  by_currency: CalibrationBucket[];
  outcomes: { vindicated: number; regretted: number; pending: number };
  trend: { last_90d: number; last_180d: number; last_365d: number };
  soften_min_count: number;
  soften_min_ratio: number;
};

function _stringifyDetail(d: any): string {
  if (!d) return "Request failed";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) {
    return d.map((e: any) => (e && typeof e === "object" ? e.msg || JSON.stringify(e) : String(e))).join("; ");
  }
  if (typeof d === "object") return d.msg || JSON.stringify(d);
  return String(d);
}

// Called when an authenticated request returns 401 (AuthContext signs out).
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/** Sent on every call so the server knows which app build is talking. */
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

async function request<T>(
  path: string,
  options: { method?: string; body?: any; auth?: boolean } = {},
): Promise<T> {
  const { method = "GET", body, auth = false } = options;
  // Multipart bodies (FormData) set their own Content-Type boundary.
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const headers: Record<string, string> = isForm ? {} : { "Content-Type": "application/json" };
  headers["X-App-Version"] = APP_VERSION;
  if (auth) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail = data && typeof data === "object" ? data.detail ?? data.message : data;
    const serverText = typeof detail === "string" && detail.trim() && !detail.trim().startsWith("<") ? detail.trim() : "";
    let message = _stringifyDetail(detail);
    if (res.status === 413) message = "That file is too large.";
    else if (res.status === 429) message = serverText || "You've reached the limit for this. Please try again later.";
    else if (res.status === 503) message = serverText || "This is temporarily unavailable. Please try again shortly.";
    if (res.status === 413 || res.status === 429 || res.status === 503) showToast(message);
    if (res.status === 401 && auth && unauthorizedHandler) unauthorizedHandler();
    // A Premium-only answer anywhere: offer the Premium screen.
    if (res.status === 403 && /premium/i.test(message) && !path.startsWith("/billing")) showPremiumPrompt(message);
    throw { status: res.status, message } as ApiError;
  }
  return data as T;
}

export type PostCreationDecompositionPreference =
  | "always_ask"
  | "always_decompose"
  | "always_skip";

export type UserResponse = {
  id: string;
  email: string;
  name?: string | null;
  portfolio_setup_completed_at?: string | null;
  portfolio_reporting_currency?: string | null;
  post_creation_decomposition_preference?: PostCreationDecompositionPreference;
};

/**
 * Batch 2B9 — Editable draft Plan → Phase → Milestone → Task → Required
 * Check-in hierarchy shared with the backend `planning_engine.py`.
 */
export type PlanningRequiredCheckinDraft = {
  id: string;
  title: string;
  prompt: string;
  cadence: "once" | "daily" | "weekly" | "monthly" | "quarterly";
};

export type PlanningTaskDraft = {
  id: string;
  title: string;
  description?: string | null;
  due_date?: string | null;
  priority: "low" | "medium" | "high";
  required_checkins: PlanningRequiredCheckinDraft[];
};

export type PlanningMilestoneDraft = {
  id: string;
  title: string;
  description?: string | null;
  target_date?: string | null;
  tasks: PlanningTaskDraft[];
};

export type PlanningPhaseDraft = {
  id: string;
  title: string;
  description?: string | null;
  milestones: PlanningMilestoneDraft[];
};

export type PlanningPlanDraft = {
  id: string;
  title: string;
  phases: PlanningPhaseDraft[];
};

export type PlanningDraftHierarchyResponse = {
  conversation_id: string;
  message_id: string;
  proposal_revision: number;
  plan: PlanningPlanDraft;
};

export type PlanningHierarchyEntityType =
  | "plan"
  | "phase"
  | "milestone"
  | "task"
  | "required_checkin";

export type PlanningHierarchyOperationRequest = {
  operation_id: string;
  expected_revision: number;
  action: "add" | "update" | "delete" | "move" | "duplicate";
  entity_type: PlanningHierarchyEntityType;
  entity_id?: string | null;
  parent_id?: string | null;
  position?: number | null;
  values?: Record<string, unknown> | null;
};

/**
 * Batch 2B9.1 — shape of the message rows exposed on the conversation
 * returned by ``POST /planning/conversations/{cid}/materialize``. Extra
 * message fields are ignored here; the editor only needs to look up the
 * materialized message by id and read its summary.
 */
export type PlanningMaterializedMessage = {
  id: string;
  materialized_at?: string | null;
  materialized_summary?: string | null;
  materialization_state?: string | null;
};

export type PlanningMaterializeResponse = {
  conversation: {
    messages: PlanningMaterializedMessage[];
    [key: string]: unknown;
  };
  result: Record<string, unknown>;
};

/**
 * RFC 4122 version-4 UUID generator. Dependency-free — combines Math.random
 * with the standard v4 bit patterns. This id is used solely for backend
 * idempotency of draft hierarchy operations; it is not a security token.
 */
export function createPlanningOperationId(): string {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return (
    hex.slice(0, 4).join("") +
    "-" +
    hex.slice(4, 6).join("") +
    "-" +
    hex.slice(6, 8).join("") +
    "-" +
    hex.slice(8, 10).join("") +
    "-" +
    hex.slice(10, 16).join("")
  );
}

export type PlanningSpaceMoneyRow = {
  liquid_effective: string;
  reserved: string;
  available_unreserved: string;
};

export type PlanningSpaceTimeCapacity = {
  week_start_date: string;
  total_minutes: number;
  committed_minutes: number;
  available_minutes: number;
  overlapping_minutes: number;
  baseline_committed_minutes: number;
  reserved_minutes: number;
  capacity_basis: "recorded_commitments_and_active_reservations";
  is_estimate: boolean;
};

export type PlanningSpaceMoneyCapacity = {
  by_currency: Record<string, PlanningSpaceMoneyRow>;
  pending_events: unknown[];
};

export type PlanningSpacePlanSummary = {
  id: string;
  title: string;
  status: string;
  created_at: string;
};

export type PlanningSpaceTarget = {
  target_type: "goal" | "project";
  target_id: string;
  title: string;
  status: string;
  deadline: string;
  commitment_type: "postponable" | "exclusive";
  plans: PlanningSpacePlanSummary[];
  open_task_count: number;
  overdue_task_count: number;
  due_this_week_task_count: number;
  active_plan_required_checkin_count: number;
};

export type PlanningSpaceWorkload = {
  open_task_count: number;
  overdue_task_count: number;
  due_this_week_task_count: number;
};

export type PlanningSpacePortfolioTotals = {
  active_goal_count: number;
  paused_goal_count: number;
  active_project_count: number;
  paused_project_count: number;
  plan_count: number;
  open_task_count: number;
  overdue_task_count: number;
  due_this_week_task_count: number;
  active_plan_required_checkin_count: number;
};

export type PlanningSpaceResponse = {
  as_of: string;
  week_start_date: string;
  capacity: {
    time: PlanningSpaceTimeCapacity;
    money: PlanningSpaceMoneyCapacity;
  };
  targets: PlanningSpaceTarget[];
  unscoped_workload: PlanningSpaceWorkload;
  portfolio_totals: PlanningSpacePortfolioTotals;
};

export type FinanceHeadline = {
  net_worth_label?: string | null;
  left_to_spend_label?: string | null;
  worth_change?: { label: string; direction?: "up" | "down" | string } | null;
  free_this_month?: { left_label: string; of_label?: string; share_left?: number; note?: string | null } | null;
  coming_up?: { title: string; when?: string | null; amount_label?: string | null; direction?: "in" | "out" | string; date?: string | null }[];
};
export type NeedsYouItem = {
  title: string; detail?: string | null; when?: string | null; days?: number | null; area?: string | null;
  screen?: string | null; params?: Record<string, any> | null;
  action?: { label: string; method: string; path: string; body?: any } | null;
};
export type TodayThing = { task_id: string; title: string; note?: string | null; done?: boolean; status?: string };
export type TodayScreen = {
  date_label?: string;
  greeting?: string;
  things?: TodayThing[];
  more_things?: number;
  highlight?: { kind?: string; when?: string; title: string; detail?: string; screen?: string } | null;
  free_time?: { when?: string; label?: string } | null;
  money?: { label?: string; basis?: "month" | "balance" | string; share_left?: number; of_label?: string } | null;
  needs_you?: NeedsYouItem[];
  needs_you_more?: number;
  review?: { open?: number } | null;
  setup?: { done: number; of: number; next?: { screen?: string; title?: string } | null } | null;
};
export type LifeScreenCard = { key: string; title: string; line?: string | null; status?: "ok" | "attention" | "setup" | string; screen?: string };
export type LifeScreen = { cards?: LifeScreenCard[] } | LifeScreenCard[];

export const api = {
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    security_question: string;
    security_answer: string;
    invite_code?: string;
  }) => request<{ access_token: string; user: UserResponse }>("/auth/signup", { method: "POST", body: payload }),

  login: (payload: { email: string; password: string }) =>
    request<{ access_token: string; user: UserResponse }>("/auth/login", { method: "POST", body: payload }),

  me: () => request<UserResponse>("/auth/me", { auth: true }),

  logout: () => request<{ detail: string }>("/auth/logout", { method: "POST", auth: true }),

  updateProfile: (name: string) =>
    request<UserResponse>("/auth/profile", {
      method: "PATCH",
      body: { name },
      auth: true,
    }),

  updatePostCreationDecompositionPreference: (preference: PostCreationDecompositionPreference) =>
    request<UserResponse>("/auth/preferences/post-creation-decomposition", {
      method: "PATCH",
      body: { preference },
      auth: true,
    }),

  getSecurityQuestion: (email: string) =>
    request<{ security_question: string }>("/auth/security-question", { method: "POST", body: { email } }),

  forgotPassword: (payload: { email: string; security_answer: string; new_password: string }) =>
    request<{ detail: string }>("/auth/forgot-password", { method: "POST", body: payload }),

  listDomains: () =>
    request<{ id: string; name: string; is_default: boolean; created_at: string }[]>("/domains", { auth: true }),
  createDomain: (name: string) =>
    request<{ id: string; name: string; is_default: boolean }>("/domains", { method: "POST", body: { name }, auth: true }),
  updateDomain: (id: string, name: string) =>
    request<{ id: string; name: string }>(`/domains/${id}`, { method: "PUT", body: { name }, auth: true }),
  deleteDomain: (id: string) =>
    request<{ detail: string }>(`/domains/${id}`, { method: "DELETE", auth: true }),

  listGoals: () =>
    request<
      { id: string; title: string; domain_id: string; domain_name: string; target_outcome: string; deadline: string; status: string; notes: string; checkin_cadence: string; created_at: string; updated_at: string }[]
    >("/goals", { auth: true }),
  createGoal: (payload: { title: string; domain_id: string; target_outcome: string; deadline: string; status: string; notes: string; checkin_cadence?: string; checkin_anchor_date?: string; commitment_type?: "postponable" | "exclusive" }) =>
    request<{ id: string }>("/goals", { method: "POST", body: payload, auth: true }),
  getGoal: (id: string) =>
    request<{ id: string; title: string; domain_id: string; domain_name: string; target_outcome: string; deadline: string; status: string; notes: string; checkin_cadence: string; created_at: string; updated_at: string; expected_outcomes_total: number; expected_outcomes_completed: number; completion_pct: number }>(
      `/goals/${id}`,
      { auth: true },
    ),
  updateGoal: (id: string, payload: { title?: string; domain_id?: string; target_outcome?: string; deadline?: string; status?: string; notes?: string; checkin_cadence?: string; checkin_anchor_date?: string; commitment_type?: "postponable" | "exclusive" }) =>
    request<{ id: string }>(`/goals/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteGoal: (id: string) =>
    request<{ detail: string }>(`/goals/${id}`, { method: "DELETE", auth: true }),

  listExpectedOutcomes: (goalId: string) =>
    request<
      { id: string; goal_id: string; title: string; target_value: string; current_value: string; unit: string; deadline: string; status: string; notes: string }[]
    >(`/goals/${goalId}/expected-outcomes`, { auth: true }),
  createExpectedOutcome: (payload: { goal_id: string; title: string; target_value?: string; current_value?: string; unit?: string; deadline?: string; status?: string; notes?: string }) =>
    request<{ id: string }>("/expected-outcomes", { method: "POST", body: payload, auth: true }),
  getExpectedOutcome: (id: string) =>
    request<{ id: string; goal_id: string; title: string; target_value: string; current_value: string; unit: string; deadline: string; status: string; notes: string }>(
      `/expected-outcomes/${id}`,
      { auth: true },
    ),
  updateExpectedOutcome: (id: string, payload: { title?: string; target_value?: string; current_value?: string; unit?: string; deadline?: string; status?: string; notes?: string }) =>
    request<{ id: string }>(`/expected-outcomes/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteExpectedOutcome: (id: string) =>
    request<{ detail: string }>(`/expected-outcomes/${id}`, { method: "DELETE", auth: true }),

  listProjects: () =>
    request<
      { id: string; title: string; description: string; status: string; start_date: string; target_end_date: string; notes: string }[]
    >("/projects", { auth: true }),
  createProject: (payload: { title: string; description?: string; status?: string; start_date?: string; target_end_date?: string; notes?: string; commitment_type?: "postponable" | "exclusive" }) =>
    request<{ id: string }>("/projects", { method: "POST", body: payload, auth: true }),
  getProject: (id: string) =>
    request<{ id: string; title: string; description: string; status: string; start_date: string; target_end_date: string; notes: string }>(
      `/projects/${id}`,
      { auth: true },
    ),
  updateProject: (id: string, payload: { title?: string; description?: string; status?: string; start_date?: string; target_end_date?: string; notes?: string; commitment_type?: "postponable" | "exclusive" }) =>
    request<{ id: string }>(`/projects/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteProject: (id: string) =>
    request<{ detail: string }>(`/projects/${id}`, { method: "DELETE", auth: true }),

  listTasks: (params?: { goalId?: string; projectId?: string; includeCompleted?: boolean }) => {
    const parts: string[] = [];
    if (params?.goalId) parts.push(`goal_id=${encodeURIComponent(params.goalId)}`);
    if (params?.projectId) parts.push(`project_id=${encodeURIComponent(params.projectId)}`);
    if (params?.includeCompleted === false) parts.push("include_completed=false");
    const qs = parts.length ? `?${parts.join("&")}` : "";
    return request<
      { id: string; title: string; due_date: string; priority: string; status: string; notes: string; origin: string; expected_outcome_id: string | null; project_id: string | null; deferred_until: string | null; original_due_date: string | null; defer_count: number }[]
    >(`/tasks${qs}`, { auth: true });
  },
  createTask: (payload: { title: string; due_date?: string; priority?: string; status?: string; notes?: string; origin: string; expected_outcome_id?: string | null; project_id?: string | null; commitment_type?: "postponable" | "exclusive"; recurrence?: RecurrenceSpec | null }) =>
    request<{ id: string }>("/tasks", { method: "POST", body: payload, auth: true }),
  getTask: (id: string) =>
    request<{ id: string; title: string; due_date: string; priority: string; status: string; notes: string; origin: string; expected_outcome_id: string | null; project_id: string | null; deferred_until: string | null; original_due_date: string | null; defer_count: number; recurrence: RecurrenceSpec | null; series_id: string | null; occurrence_index: number }>(
      `/tasks/${id}`,
      { auth: true },
    ),
  updateTask: (id: string, payload: { title?: string; due_date?: string; priority?: string; status?: string; notes?: string; commitment_type?: "postponable" | "exclusive"; recurrence?: RecurrenceSpec | null; set_recurrence?: boolean }) =>
    request<{ id: string }>(`/tasks/${id}`, { method: "PUT", body: payload, auth: true }),
  setTaskRecurrence: (id: string, payload: RecurrenceSpec) =>
    request<any>(`/tasks/${id}/recurrence`, { method: "POST", body: payload, auth: true }),
  clearTaskRecurrence: (id: string) =>
    request<any>(`/tasks/${id}/recurrence`, { method: "DELETE", auth: true }),
  generateTaskOccurrences: (id: string, count: number) =>
    request<any[]>(`/tasks/${id}/recurrence/generate`, { method: "POST", body: { count }, auth: true }),
  deferTask: (id: string, deferred_until: string) =>
    request<{ id: string; deferred_until: string | null; defer_count: number }>(
      `/tasks/${id}/defer`, { method: "POST", body: { deferred_until }, auth: true },
    ),
  deleteTask: (id: string) =>
    request<{ detail: string }>(`/tasks/${id}`, { method: "DELETE", auth: true }),

  listCheckins: (params?: { goalId?: string; projectId?: string; q?: string }) => {
    const bits: string[] = [];
    if (params?.goalId) bits.push(`goal_id=${encodeURIComponent(params.goalId)}`);
    if (params?.projectId) bits.push(`project_id=${encodeURIComponent(params.projectId)}`);
    if (params?.q && params.q.trim()) bits.push(`q=${encodeURIComponent(params.q.trim())}`);
    const qs = bits.length ? `?${bits.join("&")}` : "";
    return request<
      { id: string; type: string; title: string; date: string; time: string; notes: string; attachment: string; expected_outcome_id: string | null; goal_id: string | null; project_id: string | null; task_id: string | null; follow_up_task_id: string | null; money_spent: string | null; money_currency: string | null }[]
    >(`/checkins${qs}`, { auth: true });
  },
  getSpending: (date: string) =>
    request<{
      date: string;
      groups: { currency: string; total: string; entries: { id: string; title: string; time: string; amount: string; notes: string; goal_id: string | null; task_id: string | null; expected_outcome_id: string | null }[] }[];
    }>(`/spending?date=${encodeURIComponent(date)}`, { auth: true }),
  listRequiredCheckins: (date: string) =>
    request<
      { goal_id: string; goal_title: string; domain_name: string; checkin_cadence: string; completed_for_period: boolean }[]
    >(`/checkins/required?date=${encodeURIComponent(date)}`, { auth: true }),

  // ---------- Portfolio: setup status ----------
  getPortfolioSetupStatus: () =>
    request<{
      completed: boolean;
      completed_at: string | null;
      reporting_currency: string | null;
      has_time_commitments: boolean;
      has_financial_accounts: boolean;
      has_monthly_money_commitments: boolean;
    }>("/portfolio/setup-status", { auth: true }),
  updatePortfolioSetupStatus: (payload: { reporting_currency?: string | null; completed?: boolean }) =>
    request<{
      completed: boolean;
      completed_at: string | null;
      reporting_currency: string | null;
      has_time_commitments: boolean;
      has_financial_accounts: boolean;
      has_monthly_money_commitments: boolean;
    }>("/portfolio/setup-status", { method: "PUT", body: payload, auth: true }),

  // ---------- Portfolio: time_commitments ----------
  listTimeCommitments: () =>
    request<
      { id: string; user_id: string; title: string; day_of_week: string; start_time: string; end_time: string; commitment_type: string; flexibility: string; effective_from: string; effective_until: string | null; source_type: string; source_id: string | null; notes: string; created_at: string; updated_at: string }[]
    >("/portfolio/time-commitments", { auth: true }),
  createTimeCommitment: (payload: { title: string; day_of_week: string; start_time: string; end_time: string; commitment_type: string; flexibility: string; effective_from: string; effective_until?: string | null; source_type?: string; source_id?: string | null; notes?: string }) =>
    request<{ id: string }>("/portfolio/time-commitments", { method: "POST", body: payload, auth: true }),
  updateTimeCommitment: (id: string, payload: Partial<{ title: string; day_of_week: string; start_time: string; end_time: string; commitment_type: string; flexibility: string; effective_from: string; effective_until: string | null; notes: string }>) =>
    request<{ id: string }>(`/portfolio/time-commitments/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteTimeCommitment: (id: string) =>
    request<{ detail: string }>(`/portfolio/time-commitments/${id}`, { method: "DELETE", auth: true }),

  // ---------- Portfolio: financial_accounts ----------
  listFinancialAccounts: () =>
    request<
      { id: string; user_id: string; account_type: string; name: string; currency: string; current_value: string; balance_as_of: string; liquidity_type: string; fixed_or_flexible: string; notes: string; created_at: string; updated_at: string }[]
    >("/portfolio/financial-accounts", { auth: true }),
  createFinancialAccount: (payload: { account_type: string; name: string; currency: string; current_value: string | number; liquidity_type: string; fixed_or_flexible: string; notes?: string }) =>
    request<{ id: string }>("/portfolio/financial-accounts", { method: "POST", body: payload, auth: true }),
  updateFinancialAccount: (id: string, payload: Partial<{ account_type: string; name: string; currency: string; current_value: string | number; liquidity_type: string; fixed_or_flexible: string; notes: string }>) =>
    request<{ id: string }>(`/portfolio/financial-accounts/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteFinancialAccount: (id: string) =>
    request<{ detail: string }>(`/portfolio/financial-accounts/${id}`, { method: "DELETE", auth: true }),

  // ---------- Portfolio: monthly_money_commitments ----------
  listMonthlyMoneyCommitments: () =>
    request<
      { id: string; user_id: string; title: string; currency: string; amount: string; commitment_type: string; fixed_or_flexible: string; start_month: string; end_month: string | null; source_type: string; source_id: string | null; notes: string; created_at: string; updated_at: string }[]
    >("/portfolio/monthly-money-commitments", { auth: true }),
  createMonthlyMoneyCommitment: (payload: { title: string; currency: string; amount: string | number; commitment_type: string; fixed_or_flexible: string; start_month: string; end_month?: string | null; source_type?: string; source_id?: string | null; notes?: string }) =>
    request<{ id: string }>("/portfolio/monthly-money-commitments", { method: "POST", body: payload, auth: true }),
  updateMonthlyMoneyCommitment: (id: string, payload: Partial<{ title: string; currency: string; amount: string | number; commitment_type: string; fixed_or_flexible: string; start_month: string; end_month: string | null; notes: string }>) =>
    request<{ id: string }>(`/portfolio/monthly-money-commitments/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteMonthlyMoneyCommitment: (id: string) =>
    request<{ detail: string }>(`/portfolio/monthly-money-commitments/${id}`, { method: "DELETE", auth: true }),

  // ---------- Portfolio: derived ----------
  getWeeklyTimeCapacity: (weekStartDate: string) =>
    request<{
      week_start_date: string;
      days: { date: string; day_of_week: string; total_minutes: number; committed_minutes: number; available_minutes: number; overlapping_minutes: number; commitments: { id: string; title: string; start_time: string; end_time: string; commitment_type: string; flexibility: string }[] }[];
    }>(`/portfolio/time-capacity/week?week_start_date=${encodeURIComponent(weekStartDate)}`, { auth: true }),
  getMonthlyMoneyPosition: (month: string, currency: string) =>
    request<{
      month: string; currency: string;
      opening_liquid_assets: string; planned_income: string;
      fixed_outflows: string; flexible_outflows: string;
      planned_savings: string; planned_investments: string;
      actual_spending: string;
      available_for_flexible_spending: string;
    }>(`/portfolio/money-position?month=${encodeURIComponent(month)}&currency=${encodeURIComponent(currency)}`, { auth: true }),
  createCheckin: (payload: any) =>
    request<{ id: string }>("/checkins", { method: "POST", body: payload, auth: true }),
  getCheckin: (id: string) =>
    request<any>(`/checkins/${id}`, { auth: true }),
  updateCheckin: (id: string, payload: { title?: string; date?: string; time?: string; notes?: string; attachment?: string; money_spent?: string | null; money_currency?: string | null; account_id?: string | null; occurred_at?: string | null; duration_minutes?: number }) =>
    request<{ id: string }>(`/checkins/${id}`, { method: "PUT", body: payload, auth: true }),
  deleteCheckin: (id: string) =>
    request<{ detail: string }>(`/checkins/${id}`, { method: "DELETE", auth: true }),

  getOutcomeTypes: () =>
    request<{ types: Record<string, { label: string; description: string; checkin_fields: { key: string; label: string; type: string; required?: boolean; options?: string[] }[]; units: string[]; progress: string }> }>(
      "/outcome-types",
      { auth: true },
    ),

  listLearningJourneys: () =>
    // Deprecated: use listGoals + filter by domain_name === "Knowledge".
    request<
      { id: string; goal_id: string; journey_type: string; has_stages: boolean; title: string; notes: string; deadline: string; status: string; checkin_cadence: string; domain_id: string; domain_name: string; expected_outcomes_total: number; expected_outcomes_completed: number; completion_pct: number; created_at: string; updated_at: string }[]
    >("/goals", { auth: true }).then((goals: any[]) =>
      goals
        .filter((g) => (g.domain_name || "").toLowerCase() === "knowledge")
        .map((g) => ({ ...g, goal_id: g.id, has_stages: false })),
    ),

  // ============================================================================
  // FINANCE ENGINE
  // ============================================================================
  getFinanceDashboard: () => request<any>("/finance/dashboard", { auth: true }),
  getFinanceScreen: () =>
    request<{ dashboard: any; planned_upcoming: PlannedItem[]; planned_this_month: PlannedMonth[]; headline?: FinanceHeadline | null }>("/screens/finance", { auth: true }),
  // Server-described action (e.g. Today "What needs you" buttons). Paths may include the /api prefix.
  call: (method: string, path: string, body?: any) =>
    request<any>(path.replace(/^\/api(?=\/)/, ""), { method, body: body ?? undefined, auth: true }),
  getTodayScreen: () => request<TodayScreen>("/screens/today", { auth: true }),
  // Purpose.
  getPurposeProfile: () => request<any>("/purpose/profile", { auth: true }),
  setPurposeProfile: (body: { causes: string[]; city: string }) => request<any>("/purpose/profile", { method: "PUT", body, auth: true }),
  purposeCauses: () => request<any>("/purpose/causes", { auth: true }),
  purposeGroups: (causes?: string[]) =>
    request<any>(`/purpose/groups${causes && causes.length ? `?${causes.map((c) => `cause=${encodeURIComponent(c)}`).join("&")}` : ""}`, { auth: true }),
  myPurposeGroups: () => request<any>("/purpose/groups/mine", { auth: true }),
  addPurposeGroup: (body: Record<string, any>) => request<any>("/purpose/groups", { method: "POST", body, auth: true }),
  updatePurposeGroup: (id: string, body: Record<string, any>) => request<any>(`/purpose/groups/${encodeURIComponent(id)}`, { method: "PATCH", body, auth: true }),
  deletePurposeGroup: (id: string) => request<any>(`/purpose/groups/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  purposeGroupTask: (id: string) => request<any>(`/purpose/groups/${encodeURIComponent(id)}/task`, { method: "POST", auth: true }),
  reportPurposeGroup: (id: string, reason: string) => request<any>(`/purpose/groups/${encodeURIComponent(id)}/report`, { method: "POST", body: { reason }, auth: true }),
  // Premium.
  getBilling: () => request<any>("/billing", { auth: true }),
  getPlans: () => request<any>("/billing/plans"),
  checkout: (plan: "monthly" | "yearly") => request<any>("/billing/checkout", { method: "POST", body: { plan }, auth: true }),
  cancelPremium: () => request<any>("/billing/cancel", { method: "POST", auth: true }),
  redeemCode: (code: string) => request<any>("/billing/redeem", { method: "POST", body: { code }, auth: true }),
  // Work.
  listWorkRoles: () => request<any[]>("/work/roles", { auth: true }),
  getWorkRole: (id: string) => request<any>(`/work/roles/${encodeURIComponent(id)}`, { auth: true }),
  createWorkRole: (body: Record<string, any>) => request<any>("/work/roles", { method: "POST", body, auth: true }),
  updateWorkRole: (id: string, body: Record<string, any>) => request<any>(`/work/roles/${encodeURIComponent(id)}`, { method: "PATCH", body, auth: true }),
  getWorkWeek: () => request<any>("/work/week", { auth: true }),
  logWorkDay: (body: { role_id: string; date: string; extra_minutes: number }) => request<any>("/work/days", { method: "POST", body, auth: true }),
  bookLeave: (body: { role_id: string; type: string; from: string; to: string; half_day: boolean; reason: string }) =>
    request<any>("/work/leave", { method: "POST", body, auth: true }),
  cancelLeave: (id: string) => request<any>(`/work/leave/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  listLeave: (roleId: string) => request<any[]>(`/work/leave?role_id=${encodeURIComponent(roleId)}`, { auth: true }),
  listWins: (roleId: string) => request<any[]>(`/work/wins?role_id=${encodeURIComponent(roleId)}`, { auth: true }),
  addWin: (body: { role_id: string; date: string; text: string }) => request<any>("/work/wins", { method: "POST", body, auth: true }),
  deleteWin: (id: string) => request<any>(`/work/wins/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  appraisalPack: (id: string) => request<any>(`/work/roles/${encodeURIComponent(id)}/appraisal-pack`, { auth: true }),
  readPayslip: (body: { file_base64: string; media_type: string; password?: string }) =>
    request<any>("/work/payslips/read", { method: "POST", body, auth: true }),
  savePayslip: (body: Record<string, any>) => request<any>("/work/payslips", { method: "POST", body, auth: true }),
  listPayslips: () => request<any[]>("/work/payslips", { auth: true }),
  // WhatsApp, invites, demand.
  getWhatsApp: () => request<any>("/whatsapp", { auth: true }),
  linkWhatsApp: () => request<any>("/whatsapp/link", { method: "POST", body: { consent: true }, auth: true }),
  pauseWhatsApp: (paused: boolean) => request<any>("/whatsapp/pause", { method: "POST", body: { paused }, auth: true }),
  unlinkWhatsApp: () => request<any>("/whatsapp/link", { method: "DELETE", auth: true }),
  myInvites: () => request<any>("/invites/mine", { auth: true }),
  demandOptions: () => request<any>("/demand/options", { auth: true }),
  updatePlanDemand: (planId: string, body: Record<string, any>) => request<any>(`/demand/plans/${encodeURIComponent(planId)}`, { method: "PATCH", body, auth: true }),
  getDemandConsent: () => request<{ on: boolean; text: string }>("/demand/consent", { auth: true }),
  setDemandConsent: (on: boolean) => request<any>("/demand/consent", { method: "PUT", body: { on }, auth: true }),
  // Learning journeys.
  listLearning: () => request<any[]>("/learning", { auth: true }),
  startLearning: (goal: string) => request<any>("/learning", { method: "POST", body: { goal }, auth: true }),
  answerLearning: (id: string, answers: Record<string, string>) =>
    request<any>(`/learning/${encodeURIComponent(id)}/answers`, { method: "POST", body: { answers }, auth: true }),
  getLearning: (id: string) => request<any>(`/learning/${encodeURIComponent(id)}`, { auth: true }),
  patchLearning: (id: string, patch: Record<string, any>) =>
    request<any>(`/learning/${encodeURIComponent(id)}`, { method: "PATCH", body: patch, auth: true }),
  acceptLearning: (id: string) => request<any>(`/learning/${encodeURIComponent(id)}/accept`, { method: "POST", auth: true }),
  deleteLearning: (id: string) => request<any>(`/learning/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  learningToday: (id: string) => request<any>(`/learning/${encodeURIComponent(id)}/today`, { auth: true }),
  chapterQuestions: (id: string, chapterKey: string) =>
    request<any>(`/learning/${encodeURIComponent(id)}/chapters/${encodeURIComponent(chapterKey)}/questions`, { auth: true }),
  logLearningSession: (id: string, body: { kind: string; chapter_key?: string; subject_key?: string; minutes: number; date: string; rating?: string }) =>
    request<any>(`/learning/${encodeURIComponent(id)}/sessions`, { method: "POST", body, auth: true }),
  getLifeScreen: () => request<LifeScreen>("/screens/life", { auth: true }),
  getFinancePosition: () => request<any>("/finance/position", { auth: true }),
  getFinanceMonthly: (month: string, currency: string) =>
    request<any>(`/finance/monthly?month=${encodeURIComponent(month)}&currency=${encodeURIComponent(currency)}`, { auth: true }),
  getFinanceForecast: () => request<any>("/finance/forecast", { auth: true }),

  listFinancialCommitments: (params?: { state?: string; currency?: string; include_terminal?: boolean }) => {
    const parts: string[] = [];
    if (params?.state) parts.push(`state=${encodeURIComponent(params.state)}`);
    if (params?.currency) parts.push(`currency=${encodeURIComponent(params.currency)}`);
    if (params?.include_terminal !== undefined) parts.push(`include_terminal=${params.include_terminal}`);
    const qs = parts.length ? `?${parts.join("&")}` : "";
    return request<any[]>(`/finance/commitments${qs}`, { auth: true });
  },
  createFinancialCommitment: (payload: {
    title: string; description?: string; amount: string | number; currency: string;
    due_date: string; priority: string;
    domain_id?: string | null; goal_id?: string | null; project_id?: string | null;
    create_task?: boolean; task_title?: string; task_due_date?: string;
  }) => request<any>("/finance/commitments", { method: "POST", body: payload, auth: true }),
  getFinancialCommitment: (id: string) =>
    request<any>(`/finance/commitments/${id}`, { auth: true }),
  updateFinancialCommitment: (id: string, payload: Partial<{ title: string; description: string; amount: string | number; currency: string; due_date: string; priority: string }>) =>
    request<any>(`/finance/commitments/${id}`, { method: "PUT", body: payload, auth: true }),
  reserveFinancialCommitment: (id: string) =>
    request<any>(`/finance/commitments/${id}/reserve`, { method: "POST", auth: true }),
  completeFinancialCommitment: (id: string, payload: { actual_amount?: string | number; actual_event_id?: string; event_date?: string; account_id?: string; occurred_at?: string }) =>
    request<any>(`/finance/commitments/${id}/complete`, { method: "POST", body: payload, auth: true }),
  recordFinancialCommitmentPayment: (
    id: string,
    payload: {
      amount: string | number;
      account_id: string;
      occurred_at: string;
      event_date: string;
      idempotency_key: string;
    },
  ) =>
    request<any>(
      `/finance/commitments/${id}/payments`,
      {
        method: "POST",
        body: payload,
        auth: true,
      },
    ),
  cancelFinancialCommitment: (id: string) =>
    request<any>(`/finance/commitments/${id}/cancel`, { method: "POST", auth: true }),
  postponeFinancialCommitment: (id: string, new_due_date: string) =>
    request<any>(`/finance/commitments/${id}/postpone`, { method: "POST", body: { new_due_date }, auth: true }),
  keepActiveFinancialCommitment: (id: string) =>
    request<any>(`/finance/commitments/${id}/keep-active`, { method: "POST", auth: true }),
  reviewFinancialCommitment: (id: string, payload: { decision: "keep" | "complete" | "cancel" | "postpone"; new_due_date?: string; actual_amount?: string | number; actual_event_id?: string; account_id?: string; occurred_at?: string }) =>
    request<any>(`/finance/commitments/${id}/review`, { method: "POST", body: payload, auth: true }),
  // Correction 2: narrow endpoint to fix an unapplied event's
  // account/time so it flows into the money service. Correction 3
  // adds optional precision + device-timezone offset fields so the
  // frontend never has to invent a noon/midnight time.
  patchEventAssignment: (id: string, payload: { account_id?: string | null; occurred_at?: string | null; event_date?: string; occurred_at_precision?: "exact" | "date_only"; occurred_at_offset_minutes?: number | null }) =>
    request<any>(`/finance/events/${id}/assignment`, { method: "PATCH", body: payload, auth: true }),
  getTaskLinkedCommitment: (taskId: string) =>
    request<any>(`/finance/task-linked-commitment/${taskId}`, { auth: true }),
  getCommitmentsDueForReview: () =>
    request<any[]>("/finance/commitments-due-for-review", { auth: true }),

  listFinancialEvents: (params?: { currency?: string; confirmation_status?: string; lifecycle_status?: string; limit?: number }) => {
    const parts: string[] = [];
    if (params?.currency) parts.push(`currency=${encodeURIComponent(params.currency)}`);
    if (params?.confirmation_status) parts.push(`confirmation_status=${encodeURIComponent(params.confirmation_status)}`);
    if (params?.lifecycle_status) parts.push(`lifecycle_status=${encodeURIComponent(params.lifecycle_status)}`);
    if (params?.limit) parts.push(`limit=${params.limit}`);
    const qs = parts.length ? `?${parts.join("&")}` : "";
    return request<any[]>(`/finance/events${qs}`, { auth: true });
  },
  createFinancialEvent: (payload: { amount: string | number; currency: string; direction: "outflow" | "inflow"; event_date: string; description?: string; source?: string; source_reference?: string; confirmation_status?: string; checkin_id?: string; commitment_id?: string }) =>
    request<any>("/finance/events", { method: "POST", body: payload, auth: true }),
  confirmFinancialEvent: (id: string) =>
    request<any>(`/finance/events/${id}/confirm`, { method: "POST", auth: true }),
  rejectFinancialEvent: (id: string) =>
    request<any>(`/finance/events/${id}/reject`, { method: "POST", auth: true }),

  // Correction 3 — allocation CRUD. Allocations classify slices of a
  // single financial event to commitments / expected incomes. They
  // never move the account balance.
  createAllocation: (eventId: string, payload: { target_type: "commitment" | "expected_income"; target_id: string; amount: string | number; idempotency_key: string }) =>
    request<any>(`/finance/events/${eventId}/allocations`, { method: "POST", body: payload, auth: true }),
  updateAllocation: (eventId: string, allocationId: string, payload: { amount: string | number }) =>
    request<any>(`/finance/events/${eventId}/allocations/${allocationId}`, { method: "PATCH", body: payload, auth: true }),
  voidAllocation: (eventId: string, allocationId: string) =>
    request<any>(`/finance/events/${eventId}/allocations/${allocationId}/void`, { method: "POST", auth: true }),

  listDedupeCandidates: () => request<any[]>("/finance/dedupe-candidates", { auth: true }),
  resolveDedupe: (candidateId: string, resolution: "same" | "different", canonical_event_id?: string) =>
    request<any>(`/finance/dedupe-candidates/${candidateId}/resolve`, { method: "POST", body: { resolution, canonical_event_id }, auth: true }),

  getFinancialAudit: (recordType: string, recordId: string) =>
    request<any>(`/finance/audit/${encodeURIComponent(recordType)}/${encodeURIComponent(recordId)}`, { auth: true }),

  // -- Finance Advanced (§15–§26) --
  getTwinForecasts: () => request<any>("/finance/forecasts", { auth: true }),
  reconciliationSuggestions: () => request<any[]>("/finance/reconciliation/suggestions", { auth: true }),
  reconcileConfirm: (eventId: string, payload: { commitment_id: string; actual_amount_override?: string | number }) =>
    request<any>(`/finance/reconciliation/${eventId}/confirm`, { method: "POST", body: payload, auth: true }),
  reconcileReject: (eventId: string) =>
    request<any>(`/finance/reconciliation/${eventId}/reject`, { method: "POST", auth: true }),

  listExpectedIncome: () => request<any[]>("/finance/expected-income", { auth: true }),
  createExpectedIncome: (payload: { title: string; amount: string | number; currency: string; expected_date: string; classification: "confirmed" | "expected"; description?: string }) =>
    request<any>("/finance/expected-income", { method: "POST", body: payload, auth: true }),
  confirmExpectedInclusion: (id: string, include_in_forecast: boolean) =>
    request<any>(`/finance/expected-income/${id}/confirm-inclusion`, { method: "POST", body: { include_in_forecast }, auth: true }),
  markExpectedReceived: (id: string, payload?: { event_id?: string; actual_amount?: string | number; event_date?: string; account_id?: string; occurred_at?: string }) =>
    request<any>(`/finance/expected-income/${id}/received`, { method: "POST", body: payload || {}, auth: true }),
  deleteExpectedIncome: (id: string) =>
    request<{ detail: string }>(`/finance/expected-income/${id}`, { method: "DELETE", auth: true }),

  runDecisionAssessment: (payload: { amount: string | number; currency: string; due_date: string; priority: string }) =>
    request<any>("/finance/decision-assessment", { method: "POST", body: payload, auth: true }),
  recordOverride: (payload: any) => request<any>("/finance/overrides", { method: "POST", body: payload, auth: true }),
  setOverrideOutcome: (id: string, outcome: "vindicated" | "regretted" | "pending", notes?: string) =>
    request<{ ok: boolean; outcome: string }>(
      `/finance/overrides/${id}/outcome`,
      { method: "POST", body: { outcome, notes }, auth: true },
    ),
  getCalibration: () => request<CalibrationProfile>("/finance/calibration", { auth: true }),

  rebalanceCandidates: (currency: string, exclude_id?: string) =>
    request<any[]>(`/finance/rebalance-candidates?currency=${encodeURIComponent(currency)}${exclude_id ? `&exclude_id=${encodeURIComponent(exclude_id)}` : ""}`, { auth: true }),

  getPlanningSpace: (weekStartDate?: string) => {
    const query = weekStartDate
      ? `?week_start_date=${encodeURIComponent(weekStartDate)}`
      : "";
    return request<PlanningSpaceResponse>(
      `/planning-space/current${query}`,
      { auth: true },
    );
  },

  // -- Planning Engine (Conversational) --
  planningGetConversation: (target_type: "goal" | "project", target_id: string) =>
    request<any>(`/planning/${target_type}/${target_id}/conversation`, { auth: true }),
  planningSendMessage: (target_type: "goal" | "project", target_id: string, content: string) =>
    request<any>(`/planning/${target_type}/${target_id}/messages`, {
      method: "POST", body: { content }, auth: true,
    }),
  planningReset: (target_type: "goal" | "project", target_id: string) =>
    request<any>(`/planning/${target_type}/${target_id}/reset`, { method: "POST", auth: true }),
  planningMaterialize: (
    conversation_id: string,
    message_id: string,
    expected_proposal_revision?: number,
  ) => {
    const body: { message_id: string; expected_proposal_revision?: number } = { message_id };
    if (typeof expected_proposal_revision === "number") {
      body.expected_proposal_revision = expected_proposal_revision;
    }
    return request<PlanningMaterializeResponse>(`/planning/conversations/${conversation_id}/materialize`, {
      method: "POST", body, auth: true,
    });
  },
  planningGetDraftHierarchy: (conversation_id: string, message_id: string) =>
    request<PlanningDraftHierarchyResponse>(
      `/planning/conversations/${conversation_id}/proposals/${message_id}/hierarchy`,
      { auth: true },
    ),
  planningApplyDraftHierarchyOperation: (
    conversation_id: string,
    message_id: string,
    operation: PlanningHierarchyOperationRequest,
  ) =>
    request<PlanningDraftHierarchyResponse & { operation_id: string }>(
      `/planning/conversations/${conversation_id}/proposals/${message_id}/hierarchy/operations`,
      { method: "POST", body: operation, auth: true },
    ),

  // -- Goal Merge Wizard (manual) --
  mergePreview: (goal_ids: string[]) =>
    request<any>("/planning/merge/preview", { method: "POST", body: { goal_ids }, auth: true }),
  mergeApply: (payload: {
    goal_ids: string[];
    survivor_id: string;
    outcome_rules: { outcome_id: string; action: "keep" | "nest" | "delete"; parent_outcome_id?: string | null }[];
    delete_duplicate_ids?: string[];
    tradeoffs?: { kind: "goal" | "project" | "task"; id: string; action: "postpone" | "cancel"; new_due_date?: string }[];
  }) =>
    request<any>("/planning/merge/apply", { method: "POST", body: payload, auth: true }),

  // -- Inbox: brain dump, daily review, nuggets --
  createInboxDump: (payload: { text: string; client_dump_id: string; timezone: string }) =>
    request<InboxDumpResponse>("/inbox/dumps", { method: "POST", body: payload, auth: true }),
  sortInboxDump: (dumpId: string) =>
    request<InboxDumpResponse>(`/inbox/dumps/${dumpId}/sort`, { method: "POST", auth: true }),
  getInboxReview: () => request<InboxReviewResponse>("/inbox/review", { auth: true }),
  submitInboxReview: (decisions: { item_id: string; decision: InboxDecision }[]) =>
    request<InboxReviewResponse>("/inbox/review", { method: "POST", body: { decisions }, auth: true }),
  migrateInboxItem: (
    itemId: string,
    payload: {
      destination: "task" | "calendar" | "wishlist";
      next_step: string;
      due_date?: string;
      time?: string;
      project_id?: string;
    },
  ) => request<any>(`/inbox/items/${itemId}/migrate`, { method: "POST", body: payload, auth: true }),
  getInboxPatterns: () => request<InboxPatternsResponse>("/inbox/patterns", { auth: true }),
  refreshInboxPatterns: () =>
    request<InboxPatternsResponse>("/inbox/patterns", { method: "POST", auth: true }),

  // -- Welcome wizard / setup --
  listPeople: () => request<any[]>("/people", { auth: true }),
  createPerson: (payload: { name: string; relation: string; circle: string; birthday?: string | null }) =>
    request<any>("/people", { method: "POST", body: payload, auth: true }),
  getTimeReport: (weekStart?: string) =>
    request<any>(`/reports/time${weekStart ? `?week_start=${encodeURIComponent(weekStart)}` : ""}`, { auth: true }),
  getAccountSetup: () => request<AccountSetup>("/account/setup", { auth: true }),
  // -- Investments: CAS / demat statement import (Premium) --
  casPreview: (file_base64: string, password: string) =>
    request<any>("/investments/cas/preview", { method: "POST", body: { file_base64, password }, auth: true }),
  casApply: (id: string, payload: { links: Record<string, string>; replaces: string[] }) =>
    request<any>(`/investments/cas/${encodeURIComponent(id)}/apply`, { method: "POST", body: payload, auth: true }),
  casList: () => request<any>("/investments/cas", { auth: true }),
  // -- Habits to change --
  listHabits: () => request<any[]>("/habits", { auth: true }),
  getHabitKinds: () => request<Record<string, { label: string; goals: string[]; unit: string }>>("/habits/kinds", { auth: true }),
  createHabit: (payload: Record<string, any>) => request<any>("/habits", { method: "POST", body: payload, auth: true }),
  getHabit: (id: string) => request<any>(`/habits/${encodeURIComponent(id)}`, { auth: true }),
  habitUrge: (id: string, payload: { date: string; trigger?: string }) =>
    request<any>(`/habits/${encodeURIComponent(id)}/urge`, { method: "POST", body: payload, auth: true }),
  logHabit: (id: string, payload: { date: string; amount: number; triggers: string[] }) =>
    request<any>(`/habits/${encodeURIComponent(id)}/log`, { method: "POST", body: payload, auth: true }),
  habitDreamFund: (id: string) => request<any>(`/habits/${encodeURIComponent(id)}/dream-fund`, { method: "POST", body: {}, auth: true }),
  deleteHabit: (id: string) => request<any>(`/habits/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  // -- Food --
  getFoodDay: (date: string) => request<any>(`/food/day?date=${encodeURIComponent(date)}`, { auth: true }),
  searchFoods: (q: string) => request<any[]>(`/food/search?q=${encodeURIComponent(q)}`, { auth: true }),
  readFoodPhoto: (image_base64: string, media_type: string) =>
    request<any>("/food/photo", { method: "POST", body: { image_base64, media_type }, auth: true }),
  saveMeal: (payload: { date: string; meal: string; outside: boolean; from_photo: boolean; items: ({ food_id: string; amount: number } | { name: string })[] }) =>
    request<any>("/food/meals", { method: "POST", body: payload, auth: true }),
  deleteMeal: (id: string) => request<any>(`/food/meals/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  listMyFoods: () => request<any[]>("/food/my-foods", { auth: true }),
  addMyFood: (payload: Record<string, any>) => request<any>("/food/my-foods", { method: "POST", body: payload, auth: true }),
  deleteMyFood: (id: string) => request<any>(`/food/my-foods/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  // -- Family & Relationships (people) --
  getPeopleSummary: () => request<any>("/people/summary", { auth: true }),
  listPeople: () => request<any[]>("/people", { auth: true }),
  getPerson: (id: string) => request<any>(`/people/${encodeURIComponent(id)}`, { auth: true }),
  createPerson: (payload: Record<string, any>) => request<any>("/people", { method: "POST", body: payload, auth: true }),
  updatePerson: (id: string, payload: Record<string, any>) =>
    request<any>(`/people/${encodeURIComponent(id)}`, { method: "PATCH", body: payload, auth: true }),
  deletePerson: (id: string) => request<any>(`/people/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  logMoment: (payload: { person_ids: string[]; date: string; kind: string; minutes?: number; note?: string }) =>
    request<any>("/people/moments", { method: "POST", body: payload, auth: true }),
  deleteMoment: (id: string) => request<any>(`/people/moments/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  // -- People I look after (care) + watch sync --
  listCare: () => request<any[]>("/care", { auth: true }),
  addCare: (payload: { name: string; relation: string; their_consent: true }) =>
    request<any>("/care", { method: "POST", body: payload, auth: true }),
  renameCare: (id: string, name: string) =>
    request<any>(`/care/${encodeURIComponent(id)}`, { method: "PATCH", body: { name }, auth: true }),
  deleteCare: (id: string) => request<any>(`/care/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  getHealthSync: () => request<any>("/health/sync", { auth: true }),
  disconnectHealthSource: (source_app: string, delete_data: boolean) =>
    request<any>("/health/sync/disconnect", { method: "POST", body: { source_app, delete_data }, auth: true }),
  // -- Health --
  getHealthProfile: () => request<any>(forPerson("/health/profile"), { auth: true }),
  saveHealthProfile: (profile: Record<string, any>) =>
    request<any>(forPerson("/health/profile"), { method: "PUT", body: profile, auth: true }),
  getHealthOptions: () => request<any>("/health/options", { auth: true }),
  logHealthDaily: (payload: Record<string, any>) =>
    request<any>(forPerson("/health/daily"), { method: "POST", body: payload, auth: true }),
  getHealthDashboard: () => request<any>(forPerson("/health/dashboard"), { auth: true }),
  getHealthSuggestions: () => request<any>(forPerson("/health/suggestions"), { auth: true }),
  deleteAllHealthData: () => request<any>(forPerson("/health/all"), { method: "DELETE", auth: true }),
  getCheckups: () => request<any>(forPerson("/health/checkups"), { auth: true }),
  markCheckupDone: (key: string, date: string) =>
    request<any>(forPerson(`/health/checkups/${encodeURIComponent(key)}/done`), { method: "POST", body: { date }, auth: true }),
  readLabReport: (file_base64: string, media_type: string) =>
    request<any>(forPerson("/health/labs/read"), { method: "POST", body: { file_base64, media_type }, auth: true }),
  saveLabReport: (payload: { report_date: string; lab?: string | null; results: any[] }) =>
    request<any>(forPerson("/health/labs"), { method: "POST", body: payload, auth: true }),
  listLabReports: () => request<any[]>(forPerson("/health/labs"), { auth: true }),
  deleteLabReport: (id: string) => request<any>(forPerson(`/health/labs/${encodeURIComponent(id)}`), { method: "DELETE", auth: true }),
  getHealthProgress: () => request<any>(forPerson("/health/progress"), { auth: true }),
  getDoctorSummary: (includePrivate: boolean) =>
    request<any>(forPerson(`/health/doctor-summary${includePrivate ? "?include_private=true" : ""}`), { auth: true }),
  getDoctorSummaryText: (includePrivate: boolean) =>
    request<string>(forPerson(`/health/doctor-summary?format=text${includePrivate ? "&include_private=true" : ""}`), { auth: true }),
  // -- New planner (plan chat + life plans) --
  planChat: (payload: { message: string; chat_id?: string }) =>
    request<any>("/plan-chat", { method: "POST", body: payload, auth: true }),
  getPlanChat: (chatId: string) => request<any>(`/plan-chat/${encodeURIComponent(chatId)}`, { auth: true }),
  listLifePlans: () => request<any>("/life-plans", { auth: true }),
  getLifePlan: (id: string) => request<any>(`/life-plans/${encodeURIComponent(id)}`, { auth: true }),
  acceptLifePlan: (id: string) => request<any>(`/life-plans/${encodeURIComponent(id)}/accept`, { method: "POST", body: {}, auth: true }),
  deleteLifePlan: (id: string) => request<any>(`/life-plans/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  bookLifePlanSlot: (id: string, payload: { requirement_id: string; date: string; start: string; minutes: number }) =>
    request<any>(`/life-plans/${encodeURIComponent(id)}/book`, { method: "POST", body: payload, auth: true }),
  answerLifePlanRequirement: (id: string, rid: string, answer: "yes" | "no" | "unknown") =>
    request<any>(`/life-plans/${encodeURIComponent(id)}/requirements/${encodeURIComponent(rid)}/answer`, { method: "POST", body: { answer }, auth: true }),
  // -- Family net worth --
  getFamily: () => request<any>("/family", { auth: true }),
  createFamily: () => request<any>("/family", { method: "POST", body: {}, auth: true }),
  acceptFamilyInvite: (id: string, share: "total" | "full") =>
    request<any>(`/family/invites/${encodeURIComponent(id)}/accept`, { method: "POST", body: { share }, auth: true }),
  declineFamilyInvite: (id: string) =>
    request<any>(`/family/invites/${encodeURIComponent(id)}/decline`, { method: "POST", body: {}, auth: true }),
  inviteToFamily: (pamphlet_id: string, relation: string) =>
    request<any>("/family/invite", { method: "POST", body: { pamphlet_id, relation }, auth: true }),
  addFamilyMember: (name: string, relation: string) =>
    request<any>("/family/members", { method: "POST", body: { name, relation }, auth: true }),
  updateFamilyMe: (share: "total" | "full") =>
    request<any>("/family/me", { method: "PATCH", body: { share }, auth: true }),
  leaveFamily: () => request<any>("/family/leave", { method: "POST", body: {}, auth: true }),
  addFamilyItem: (payload: { side: "asset" | "liability"; group: string; name: string; amount: string; shares: Record<string, number> }) =>
    request<any>("/family/items", { method: "POST", body: payload, auth: true }),
  deleteFamilyItem: (id: string) => request<any>(`/family/items/${encodeURIComponent(id)}`, { method: "DELETE", auth: true }),
  getFamilyNetWorth: () => request<any>("/family/net-worth", { auth: true }),
  // -- Things I own & owe (life objects, Premium) --
  listLifeObjects: () => request<any>("/life-objects", { auth: true }),
  createLifeObject: (payload: Record<string, any>) =>
    request<any>("/life-objects", { method: "POST", body: payload, auth: true }),
  getLifeObject: (id: string) => request<any>(`/life-objects/${encodeURIComponent(id)}`, { auth: true }),
  updateLifeObject: (id: string, payload: { ended_on?: string; sold_for?: string | null }) =>
    request<any>(`/life-objects/${encodeURIComponent(id)}`, { method: "PATCH", body: payload, auth: true }),
  getLifeObjectSchedule: (id: string) => request<any>(`/life-objects/${encodeURIComponent(id)}/schedule`, { auth: true }),
  getLifeObjectFuel: (id: string) => request<any>(`/life-objects/${encodeURIComponent(id)}/fuel`, { auth: true }),
  // -- Statements (reports) --
  getNetWorthReport: () => request<any>("/reports/net-worth", { auth: true }),
  getIncomeExpenditureReport: (month: string) =>
    request<any>(`/reports/income-expenditure?month=${encodeURIComponent(month)}`, { auth: true }),
  getCashFlowReport: (month: string) =>
    request<any>(`/reports/cash-flow?month=${encodeURIComponent(month)}`, { auth: true }),
  getReportEntries: (category: string, start: string, end: string) =>
    request<any>(`/reports/entries?category=${encodeURIComponent(category)}&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, { auth: true }),
  downloadAccountExport: () => downloadAccountExport(),
  deleteAccount: (password: string) =>
    request<any>("/account", { method: "DELETE", body: { password, confirm: "DELETE" }, auth: true }),

  // -- Nudges --
  registerNudgeDevice: (payload: { token: string; platform: "android" | "ios" }) =>
    request<any>("/nudges/devices", { method: "POST", body: payload, auth: true }),
  unregisterNudgeDevice: (token: string) =>
    request<any>(`/nudges/devices?token=${encodeURIComponent(token)}`, { method: "DELETE", auth: true }),
  getNudgeSettings: () => request<NudgeSettingsResponse>("/nudges/settings", { auth: true }),
  updateNudgeSettings: (payload: NudgeSettingsUpdate) =>
    request<NudgeSettings>("/nudges/settings", { method: "PUT", body: payload, auth: true }),
  listNudges: (limit = 20) => request<Nudge[]>(`/nudges?limit=${limit}`, { auth: true }),
  markNudgeOpened: (id: string) =>
    request<any>(`/nudges/${id}/opened`, { method: "POST", auth: true }),

  // -- Statements --
  uploadStatement: (form: FormData) =>
    request<Statement>("/statements", { method: "POST", body: form, auth: true }),
  listStatements: () => request<Statement[]>("/statements", { auth: true }),
  getStatement: (id: string) => request<StatementDetail>(`/statements/${id}`, { auth: true }),
  deleteStatement: (id: string) =>
    request<any>(`/statements/${id}`, { method: "DELETE", auth: true }),
  deleteAllStatements: () => request<any>("/statements", { method: "DELETE", auth: true }),
  downloadStatementFile: (id: string, filename: string) => downloadStatementFile(id, filename),

  // -- Money book (ledger conversion) --
  getLedgerConversionPreview: () =>
    request<LedgerConversionPreview>("/ledger/conversion/preview", { auth: true }),
  applyLedgerConversion: (fingerprint: string) =>
    request<any>("/ledger/conversion/apply", { method: "POST", body: { fingerprint }, auth: true }),

  // -- Statement review & confirm --
  getStatementSuggestions: (id: string) =>
    request<StatementSuggestions>(`/statements/${id}/suggestions`, { auth: true }),
  linkStatementAccount: (id: string, accountId: string) =>
    request<any>(`/statements/${id}/link`, { method: "POST", body: { account_id: accountId }, auth: true }),
  confirmStatement: (id: string, decisions: StatementDecision[]) =>
    request<StatementConfirmResult>(`/statements/${id}/confirm`, { method: "POST", body: { decisions }, auth: true }),

  // -- Planned money --
  listPlannedMoney: (includeDone = false) =>
    request<PlannedItem[]>(`/planned-money${includeDone ? "?include_done=true" : ""}`, { auth: true }),
  createPlannedMoney: (payload: PlannedItemInput) =>
    request<PlannedItem>("/planned-money", { method: "POST", body: payload, auth: true }),
  updatePlannedMoney: (id: string, payload: Partial<PlannedItemInput> & { status?: string }) =>
    request<PlannedItem>(`/planned-money/${id}`, { method: "PATCH", body: payload, auth: true }),
  deletePlannedMoney: (id: string) =>
    request<any>(`/planned-money/${id}`, { method: "DELETE", auth: true }),
  plannedMoneyMonths: (start: string, count = 12) =>
    request<PlannedMonth[] | { months: PlannedMonth[] }>(`/planned-money/months?start=${start}&count=${count}`, { auth: true }),
};

export type PlannedPurpose = "income" | "spend" | "saving" | "investment" | "loan_payment" | "other";
export type PlannedRepeat = "once" | "monthly" | "yearly";
export type PlannedItem = {
  id: string;
  title: string;
  direction: "in" | "out";
  purpose: PlannedPurpose;
  amount: string | number;
  currency: string;
  repeat: PlannedRepeat;
  date?: string | null;
  start_month?: string | null;
  end_month?: string | null;
  certainty: "sure" | "maybe";
  set_aside?: boolean;
  status?: string;
  done_amount?: string | number | null;
  remaining_amount?: string | number | null;
  source?: string | null;
  editable?: boolean;
};
export type PlannedItemInput = {
  title: string;
  direction: "in" | "out";
  purpose: PlannedPurpose;
  amount: string;
  currency: string;
  repeat: PlannedRepeat;
  date?: string | null;
  start_month?: string | null;
  end_month?: string | null;
  certainty: "sure" | "maybe";
  set_aside: boolean;
};
export type PlannedMonth = {
  month: string;
  currency?: string;
  income?: string | number;
  spend?: string | number;
  moves?: string | number;
  set_aside?: string | number;
  maybe_in?: string | number;
  maybe_out?: string | number;
};

export type StatementSuggestion = {
  action?: string | null;
  kind?: string | null;
  category?: string | null;
  counter_account_id?: string | null;
  duplicate_of?: string | null;
  merge_with?: string | null;
  confidence?: string | null;
  why?: string | null;
};
export type StatementSuggestionLine = {
  n: number;
  date?: string;
  description?: string;
  debit?: string | number | null;
  credit?: string | number | null;
  suggestion?: StatementSuggestion | null;
};
export type StatementSuggestions = {
  account_id?: string | null;
  account_suggestions?: string[];
  lines?: StatementSuggestionLine[];
};
export type StatementDecision = {
  n: number;
  action: string | null;
  kind: string | null;
  category: string | null;
  counter_account_id: string | null;
  duplicate_of: string | null;
  merge_with: string | null;
  always?: boolean;
};
export type StatementConfirmResult = {
  created?: number;
  linked_to_existing?: number;
  merged?: number;
  skipped?: number;
  balance_check?: {
    available?: boolean;
    matches?: boolean;
    ledger_balance?: string | number | null;
    statement_closing?: string | number | null;
  } | null;
};

/** GET /statements/{id}/file with auth, then open (web) or share (native) the PDF. */
async function downloadStatementFile(id: string, filename: string): Promise<void> {
  const token = await getToken();
  const url = `${BASE_URL}/api/statements/${id}/file`;
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const safeName = (filename || `statement-${id}.pdf`).replace(/[^\w.\- ]+/g, "_");
  if (Platform.OS === "web") {
    const res = await fetch(url, { headers });
    if (!res.ok) {
      const text = await res.text();
      let detail: any = text;
      try { detail = JSON.parse(text)?.detail ?? text; } catch { /* plain-text error */ }
      throw { status: res.status, message: _stringifyDetail(detail) || "Download failed" } as ApiError;
    }
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = safeName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    return;
  }
  const target = `${FileSystem.cacheDirectory}${safeName.endsWith(".pdf") ? safeName : `${safeName}.pdf`}`;
  const result = await FileSystem.downloadAsync(url, target, { headers });
  if (result.status < 200 || result.status >= 300) {
    let detail: any = "Download failed";
    try { detail = JSON.parse(await FileSystem.readAsStringAsync(result.uri))?.detail ?? detail; } catch { /* not JSON */ }
    throw { status: result.status, message: _stringifyDetail(detail) } as ApiError;
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(result.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
  }
}

/** GET /account/export → hymn-data-YYYY-MM-DD.json, then the share sheet (web: browser download). */
async function downloadAccountExport(): Promise<void> {
  const data = await request<any>("/account/export", { auth: true });
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const name = `hymn-data-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
  const json = JSON.stringify(data, null, 2);
  if (Platform.OS === "web") {
    const blobUrl = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    return;
  }
  const target = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(target, json, { encoding: FileSystem.EncodingType.UTF8 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target, { mimeType: "application/json", UTI: "public.json", dialogTitle: "Your Hymn data" });
  }
}

export type StatementStatus = "reading" | "ready" | "needs_review" | "failed" | string;
export type Statement = {
  id: string;
  filename: string;
  status: StatementStatus;
  metadata?: { institution?: string | null; period_start?: string | null; period_end?: string | null } | null;
};
export type StatementProblem = { line?: number | null; line_number?: number | null; message?: string; problem?: string; reason?: string; detail?: string };
export type StatementLine = {
  line?: number;
  line_number?: number;
  date?: string;
  description?: string;
  debit?: string | number | null;
  credit?: string | number | null;
  balance?: string | number | null;
};
export type StatementDetail = Statement & {
  verification?: { problems?: StatementProblem[] } | null;
  lines?: StatementLine[];
};
export type LedgerConversionPreview = {
  summary?: string[];
  accounts?: { id?: string; name: string; currency: string; opening_balance: string | number; ledger_balance_today: string | number }[];
  already_converted?: boolean;
  verification?: { balances_match?: boolean; spending_matches?: boolean } | null;
  fingerprint?: string;
};

export type NudgeTimedSection = { enabled?: boolean | null; time?: string | null };
export type NudgeSettings = {
  daily_review?: { enabled?: boolean | null; time?: string | null; adaptive?: boolean | null };
  daily_review_plan?: { explanation?: string | null } | null;
  weekly_patterns?: { enabled?: boolean | null; weekday?: number | null; time?: string | null };
  reminders?: { enabled?: boolean | null };
  health?: NudgeTimedSection;
  people?: NudgeTimedSection;
  learning?: NudgeTimedSection;
  work?: NudgeTimedSection;
  quiet_hours?: { start?: string | null; end?: string | null };
  timezone?: string | null;
};
/** GET /nudges/settings returns the sections under `settings`. */
export type NudgeSettingsResponse = {
  settings?: NudgeSettings;
  timezone?: string | null;
  daily_review_plan?: { explanation?: string | null } | null;
} & NudgeSettings;
export type AccountSetupStep = { key: string; title: string; why?: string; screen: string; done: boolean; optional?: boolean };
export type AccountSetup = { steps: AccountSetupStep[]; done: number; of: number; complete: boolean; next: AccountSetupStep | null };

export type NudgeSettingsUpdate = {
  daily_review?: Partial<NonNullable<NudgeSettings["daily_review"]>>;
  weekly_patterns?: Partial<NonNullable<NudgeSettings["weekly_patterns"]>>;
  reminders?: Partial<NonNullable<NudgeSettings["reminders"]>>;
  health?: Partial<NudgeTimedSection>;
  people?: Partial<NudgeTimedSection>;
  learning?: Partial<NudgeTimedSection>;
  work?: Partial<NudgeTimedSection>;
  quiet_hours?: Partial<NonNullable<NudgeSettings["quiet_hours"]>>;
  timezone?: string;
};
export type Nudge = {
  id: string;
  title: string;
  body: string;
  created_at?: string;
  sent_at?: string;
  data?: { screen?: string; for?: string; [key: string]: unknown } | null;
};
export type InboxPatternsResponse = {
  stats?: {
    captured?: number;
    completed?: number;
    discarded?: number;
    migrated?: number;
    avoided?: { id?: string; text: string; review_count: number }[];
  } | null;
  insight?: {
    summary?: string;
    themes?: any[];
    avoidance?: any[];
    suggestions?: any[];
  } | null;
  created_at?: string;
};

export type InboxCategory = "task" | "reminder" | "idea" | "plan" | "unsorted";
export type InboxItem = { id: string; text: string; category: InboxCategory | string };
export type InboxDump = { id: string; status: string };
export type InboxDumpResponse = { dump: InboxDump; items: InboxItem[]; ack: string };
export type InboxDecision = "done" | "discard" | "nugget" | "keep";
export type InboxReviewResponse = {
  prompt?: string;
  items?: InboxItem[];
  open_total?: number;
  nuggets?: InboxItem[];
  migrate_prompt?: string;
};
