import type {
  CitizenReport,
  CrewInfo,
  DMAInfo,
  HealthResponse,
  IngestLogItem,
  MetricPoint,
  OperationalCase,
  PriorityQueueResponse,
} from "./types";

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

const KEY_STORAGE = "neuraflow_operator_key";
const ROLE_STORAGE = "neuraflow_operator_role";

export function getApiBaseUrl(): string {
  return API_BASE;
}

export function getStoredApiKey(): string {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(KEY_STORAGE) || "";
}

export function getStoredRole(): string {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(ROLE_STORAGE) || "";
}

export function setStoredAuth(key: string, role: string): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(KEY_STORAGE, key);
  window.sessionStorage.setItem(ROLE_STORAGE, role);
}

export function clearStoredAuth(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(KEY_STORAGE);
  window.sessionStorage.removeItem(ROLE_STORAGE);
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const key = getStoredApiKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (key && !headers["X-API-Key"]) {
    headers["X-API-Key"] = key;
  }

  const res = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      detail = body.detail || JSON.stringify(body);
    } catch {
      detail = await res.text();
    }
    if (res.status === 401 || res.status === 403) {
      detail = `${detail} (Enter Operator/Admin key to unlock.)`;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("neuraflow:auth-required", { detail }));
      }
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authStatus: () => apiFetch<{ auth_required: boolean }>("/api/v1/auth/status"),
  verifyKey: (key: string) =>
    apiFetch<{ authenticated: boolean; role: string }>("/api/v1/auth/verify", {
      method: "POST",
      headers: { "X-API-Key": key },
    }),
  health: () => apiFetch<HealthResponse>("/health"),
  metrics: () => apiFetch<Record<string, unknown>>("/metrics"),
  queue: () => apiFetch<PriorityQueueResponse>("/api/v1/prioritization/queue"),
  dmas: () => apiFetch<{ dmas: DMAInfo[] }>("/api/v1/dmas"),
  dmaMetrics: (dmaId: string) =>
    apiFetch<{
      dma_id: string;
      name: string;
      total_points: number;
      generated_points: number;
      observed_points: number;
      series: MetricPoint[];
    }>(`/api/v1/dmas/${encodeURIComponent(dmaId)}/metrics`),
  cases: () => apiFetch<{ cases: OperationalCase[] }>("/api/v1/cases"),
  createCase: (payload: { dma_id: string; owner: string; title?: string; notes?: string }) =>
    apiFetch<{ case_id: string; status: string; owner: string }>("/api/v1/cases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  transitionCase: (
    caseId: string,
    payload: {
      action: string;
      actor: string;
      owner?: string;
      assigned_crew_id?: string;
      resolution_code?: string;
      notes?: string;
      force_crew_override?: boolean;
    }
  ) =>
    apiFetch<Record<string, unknown>>(`/api/v1/cases/${encodeURIComponent(caseId)}/transition`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  exportCaseAudit: (caseId: string) =>
    apiFetch<Record<string, unknown>>(`/api/v1/cases/${encodeURIComponent(caseId)}/audit-export`),
  reports: () => apiFetch<{ total: number; ambiguous_count: number; reports: CitizenReport[] }>("/api/v1/reports"),
  resolveReportDma: (reportId: string, dmaId: string, actor = "Operator") =>
    apiFetch<Record<string, unknown>>(`/api/v1/reports/${encodeURIComponent(reportId)}/resolve-dma`, {
      method: "POST",
      body: JSON.stringify({ dma_id: dmaId, actor }),
    }),
  crews: () => apiFetch<{ reference_clock_utc?: string; crews: CrewInfo[] }>("/api/v1/crews"),
  workOrders: () => apiFetch<{ work_orders: Array<Record<string, unknown>> }>("/api/v1/work-orders"),
  ingestLogs: (status?: string) =>
    apiFetch<{ total: number; logs: IngestLogItem[] }>(
      `/api/v1/ingest/logs${status ? `?status=${encodeURIComponent(status)}` : ""}`
    ),
  runInvalidIngestTest: () =>
    apiFetch<{ accepted: number; rejected: number; rejected_rows: Array<Record<string, unknown>> }>(
      "/api/v1/ingest/invalid-test",
      { method: "POST" }
    ),
  submitReport: (row: Record<string, unknown>) =>
    apiFetch<Record<string, unknown>>("/api/v1/ingest/reports", {
      method: "POST",
      body: JSON.stringify({ source_file: "operator_ui_submit", rows: [row] }),
    }),
  replayScenario: (scenarioId: string) =>
    apiFetch<{
      replay: Record<string, unknown>;
      before: Record<string, { rank: number; score: number; confidence: number; pattern: string }>;
      after_queue: PriorityQueueResponse;
    }>(`/api/v1/scenarios/${encodeURIComponent(scenarioId)}/replay`, { method: "POST" }),
  resetScenarios: () =>
    apiFetch<Record<string, unknown>>("/api/v1/scenarios/reset", { method: "POST" }),
  offlineValidation: () => apiFetch<Record<string, unknown>>("/api/v1/validation/offline"),
  toggleResilience: (payload: {
    model_service_unavailable?: boolean;
    disabled_roles?: string[];
    simulate_db_degraded?: boolean;
  }) =>
    apiFetch<Record<string, unknown>>("/api/v1/resilience/toggle", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  systemLogs: () => apiFetch<{ logs: Array<Record<string, unknown>> }>("/api/v1/system/logs?limit=80"),
};
