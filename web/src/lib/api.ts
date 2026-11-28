import { useCallback, useEffect, useRef, useState } from "react";

export type Severity = "critical" | "high" | "medium" | "low" | "informational";
export type FindingStatus = "confirmed" | "suspected" | "unreproduced" | "false_positive" | "resolved";
export type RunMode = "ai" | "scripted" | "tools";

export interface Evidence {
  kind: string;
  description: string;
  test_path?: string | null;
  test_name?: string | null;
  output_excerpt?: string | null;
}

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  category: string;
  status: FindingStatus;
  affected: string[];
  description: string;
  impact: string;
  exploit_scenario: string;
  recommendation: string;
  evidence: Evidence[];
  regression_test?: string | null;
  regression_test_name?: string | null;
  false_positive_reason?: string | null;
  found_in_iteration: number;
  resolved_in_iteration?: number | null;
  source_tools: string[];
}

export interface Criterion {
  name: string;
  description: string;
  passed: boolean;
  detail: string;
  required: boolean;
}

export interface ToolRun {
  tool: string;
  ok: boolean;
  available: boolean;
  duration_s: number;
  summary: string;
  started_at: string;
}

export interface IterationRecord {
  iteration: number;
  contract_sha256: string;
  deployed_address: string | null;
  tool_runs: ToolRun[];
  test_outcomes: { name: string; path: string; passed: boolean; reason: string }[];
  criteria: Criterion[];
  remediation_summary: string | null;
  agent_summary: string | null;
  started_at: string;
}

export interface AuditReport {
  run_id: string;
  target: string;
  contract_names: string[];
  started_at: string;
  finished_at: string | null;
  accepted: boolean;
  verdict: string;
  iterations: IterationRecord[];
  findings: Finding[];
  limitations: string[];
  residual_risks: string[];
  tools_available: Record<string, boolean>;
  llm_usage: Record<string, unknown>;
}

export interface RunSummary {
  run_id: string;
  target: string;
  mode: RunMode;
  depth: string | null;
  sample: string | null;
  status: "running" | "finished" | "failed";
  started_at: string | null;
  finished_at: string | null;
  accepted: boolean | null;
  error: string | null;
  has_events: boolean;
  iterations: number;
  findings: Record<Severity, number>;
  findings_total: number;
  findings_open: number;
  findings_resolved: number;
  criteria_passed: number;
  criteria_total: number;
  criteria_failing: string[];
  criteria: { name: string; passed: boolean; required: boolean }[];
  categories: Record<string, number>;
}

export interface ToolFinding {
  id: string;
  tool: string;
  severity: string;
  title: string;
  triage: string | null;
  linked_finding: string | null;
  justification?: string | null;
}

export interface DiffFile {
  file: string;
  from: string;
  to: string;
  lines: string[];
  added: number;
  removed: number;
}

export interface RunDetail {
  summary: RunSummary;
  report: AuditReport | null;
  versions: string[];
  tool_findings: ToolFinding[];
  diff: DiffFile[];
}

export interface Sample {
  id: string;
  name: string;
  file: string;
  summary: string;
  note: string;
  lines: number;
  source: string;
  has_tests: boolean;
  has_playbook: boolean;
}

export interface SystemInfo {
  tools: { binary: string; name: string; role: string; installed: boolean; version: string | null }[];
  acceptance: Record<string, any>;
  depths: Record<string, any>;
  ai: { configured: boolean; model: string };
  guardrails: { title: string; detail: string }[];
}

export interface Alert {
  id: string;
  created_at: string;
  chain_id: number;
  contract: string;
  detector: string;
  severity: Severity;
  risk_score: number;
  title: string;
  suspected_behavior: string;
  transactions: string[];
  block_number: number | null;
  evidence: Record<string, unknown>;
  risk_assessment: string;
  recommended_actions: string[];
  llm_triage: string | null;
}

export interface MonitorSession {
  id: string;
  kind: "drill" | "watch";
  title: string;
  status: "running" | "finished" | "failed";
  started_at: string | null;
  finished_at: string | null;
  chain_id: number;
  sandbox: boolean;
  error: string | null;
  rpc_host?: string;
  contracts: { name: string; address: string | null }[];
  has_events: boolean;
  alerts_total: number;
  alerts: Record<Severity, number>;
}

export interface ResponsePlan {
  message: string;
  calldata: string;
  live_chain: boolean;
  requirements: string[];
  command: string;
}

export interface BzEvent {
  seq: number;
  t: number;
  type: string;
  [key: string]: any;
}

export class ApiError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* keep the status text */
    }
    throw new ApiError(message);
  }
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("json") ? res.json() : res.text()) as Promise<T>;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
};

/** Fetch JSON, optionally re-fetching on an interval. `data` stays visible while refreshing. */
export function useApi<T>(path: string | null, intervalMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const alive = useRef(true);

  const load = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api.get<T>(path);
      if (alive.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    alive.current = true;
    setLoading(!!path);
    load();
    const id = intervalMs ? window.setInterval(load, intervalMs) : undefined;
    return () => {
      alive.current = false;
      if (id) window.clearInterval(id);
    };
  }, [load, intervalMs, path]);

  return { data, error, loading, reload: load };
}
