import type {
  AuthStatusResponse,
  CompanySummary,
  MacroSnapshot,
  PipelineEvent,
  ProviderId,
  RunResult,
  VerifyCliResponse,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8000";

export async function fetchCompanies(): Promise<CompanySummary[]> {
  const res = await fetch(`${API_BASE}/api/companies`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to fetch companies (${res.status})`);
  return res.json();
}

export async function fetchMacro(dataMode = "hybrid"): Promise<MacroSnapshot> {
  const res = await fetch(`${API_BASE}/api/macro?data_mode=${encodeURIComponent(dataMode)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to fetch macro (${res.status})`);
  return res.json();
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch(`${API_BASE}/api/auth/status`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to fetch auth status (${res.status})`);
  return res.json();
}

export async function connectAccount(params: {
  provider: ProviderId;
  auth_method?: "api_key" | "cli_session" | "local";
  cli_binary?: string;
  api_key?: string;
  account_label?: string;
}): Promise<AuthStatusResponse> {
  const res = await fetch(`${API_BASE}/api/auth/connect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: params.provider,
      auth_method: params.auth_method || "api_key",
      cli_binary: params.cli_binary || null,
      api_key: params.api_key || "",
      account_label: params.account_label || "",
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `HTTP ${res.status}` }));
    throw new Error(err.detail || `Failed to connect account (${res.status})`);
  }
  return res.json();
}

export async function verifyCliSession(
  provider: ProviderId,
  cliBinary?: string
): Promise<VerifyCliResponse> {
  const res = await fetch(`${API_BASE}/api/auth/verify-cli`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, cli_binary: cliBinary || null }),
  });
  if (!res.ok) throw new Error(`CLI check failed (${res.status})`);
  return res.json();
}

export async function disconnectAccount(provider: ProviderId): Promise<AuthStatusResponse> {
  const res = await fetch(`${API_BASE}/api/auth/disconnect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider }),
  });
  if (!res.ok) throw new Error(`Failed to disconnect account (${res.status})`);
  return res.json();
}

export async function updateRouting(payload: {
  llm_mode?: "demo" | "live";
  hub_model?: string;
  specialist_model?: string;
}): Promise<AuthStatusResponse> {
  const res = await fetch(`${API_BASE}/api/auth/routing`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to update routing (${res.status})`);
  return res.json();
}

export async function startResearchRun(params: {
  ticker: string;
  data_mode: string;
  inject_error_demo: boolean;
  force_refresh?: boolean;
}): Promise<{ run_id: string; cached: boolean; stream_url: string }> {
  const res = await fetch(`${API_BASE}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Failed to start run: ${err}`);
  }
  return res.json();
}

export async function fetchRunResult(runId: string): Promise<RunResult> {
  const res = await fetch(`${API_BASE}/api/runs/${encodeURIComponent(runId)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Run not found (${res.status})`);
  return res.json();
}

export function subscribeToRunStream(
  runId: string,
  onEvent: (event: PipelineEvent) => void,
  onError: (err: unknown) => void
): EventSource {
  const es = new EventSource(`${API_BASE}/api/runs/${encodeURIComponent(runId)}/stream`);
  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as PipelineEvent;
      onEvent(parsed);
      if (parsed.event_type === "run_completed" || parsed.event_type === "run_error") {
        es.close();
      }
    } catch (err) {
      onError(err);
    }
  };
  es.onerror = (err) => {
    onError(err);
    es.close();
  };
  return es;
}

export function markdownExportUrl(runId: string): string {
  return `${API_BASE}/api/runs/${encodeURIComponent(runId)}/export/markdown`;
}
