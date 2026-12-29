export type AgentId =
  | "data_scout"
  | "macro_economist"
  | "news_sentiment"
  | "quant_analyst"
  | "valuation_modeler"
  | "trajectory_simulator"
  | "commentary_auditor"
  | "risk_advocate"
  | "memo_synthesizer"
  | "math_verifier";

export type AgentStatus = "idle" | "running" | "sandbox" | "verified" | "retrying" | "failed";

export interface CompanySummary {
  ticker: string;
  name: string;
  sector: string;
  sub_sector: string;
  share_price_lkr: number;
  change_pct: number;
  market_cap_lkr_bn: number;
  beta_vs_aspi: number;
  avg_daily_turnover_lkr_m: number;
}

export interface MacroSnapshot {
  as_of: string;
  source: string;
  cbsl_opr_pct: number;
  cbsl_sdfr_pct: number;
  cbsl_slfr_pct: number;
  awplr_pct: number;
  tbill_1y_pct: number;
  lkr_usd: number;
  lkr_usd_yoy_pct: number;
  ccpi_inflation_yoy_pct: number;
  sltda_monthly_arrivals: number;
  sltda_arrivals_yoy_pct: number;
  aspi_index: number;
  aspi_ytd_pct: number;
  sp_sl20_index: number;
  tourism_earnings_usd_m: number;
  fx_reserves_usd_bn: number;
}

export interface FactEntry {
  fact_id: string;
  source: string;
  label: string;
  value: number;
  unit: string;
  period: string;
  citation_url: string;
}

export interface ComputedMetric {
  metric_id: string;
  name: string;
  value: number;
  unit: string;
  formula: string;
  python_expr: string;
  source_fact_ids: string[];
}

export interface ValuationResult {
  dcf_fair_value_lkr: number;
  peer_pe_value_lkr: number;
  peer_pb_value_lkr: number;
  blended_target_lkr: number;
  upside_pct: number;
  wacc_pct: number;
  terminal_growth_pct: number;
  risk_free_rate_pct: number;
  rating: "BUY" | "HOLD" | "SELL";
}

export interface FeatureContribution {
  name: string;
  impact_pct: number;
  detail: string;
}

export interface TrainingStep {
  step: string;
  detail: string;
}

export interface TrajectorySimulation {
  model: string;
  paths_simulated: number;
  horizon_days: number;
  current_price_lkr: number;
  historical_dates: string[];
  historical_prices: number[];
  forecast_dates: string[];
  bull: number[];
  base: number[];
  bear: number[];
  p10: number[];
  p25: number[];
  p50: number[];
  p75: number[];
  p90: number[];
  annualized_vol_pct: number;
  annualized_drift_pct: number;
  var_95_pct: number;
  support_level: number;
  resistance_level: number;
  prob_above_current_pct: number;
  prob_hit_target_pct: number;
  target_price_lkr: number;
  training_samples: number;
  ar1_phi: number;
  ewma_vol_pct: number;
  up_regime_persistence_pct: number;
  backtest_mape_pct: number;
  backtest_directional_acc_pct: number;
  backtest_dates: string[];
  backtest_predicted: number[];
  data_source_label: string;
  equation_summary: string;
  sample_paths: number[][];
  feature_contributions: FeatureContribution[];
  training_steps: TrainingStep[];
}

export interface DiscrepancyFlag {
  id: string;
  quote: string;
  speaker: string;
  role: string;
  source_doc: string;
  claimed_direction: string;
  actual_metric_id: string;
  actual_value: number;
  actual_unit: string;
  verdict: "aligned" | "spin" | "contradiction";
  explanation: string;
}

export interface NumericClaimAudit {
  raw_text: string;
  parsed_value: number | null;
  cited_id: string | null;
  expected_value: number | null;
  relative_error_pct: number | null;
  status: "verified" | "mismatch" | "uncited";
  note: string;
}

export interface VerificationReport {
  passed: boolean;
  pass_rate_pct: number;
  attempt: number;
  total_claims: number;
  verified_count: number;
  mismatch_count: number;
  uncited_count: number;
  claims: NumericClaimAudit[];
  errors: string[];
}

export interface AgentMessage {
  id: string;
  from_agent: AgentId;
  to_agent: AgentId;
  kind: "data" | "analysis" | "critique" | "synthesis" | "audit_feedback";
  summary: string;
  payload_preview: string;
  tokens_used: number;
  timestamp: string;
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  tokens_saved_by_sandbox: number;
  by_agent: Record<string, number>;
}

export interface SandboxArtifact {
  agent_id: AgentId;
  title: string;
  backend: string;
  ast_verified: boolean;
  success: boolean;
  duration_ms: number;
  code: string;
  stdout: string;
  stderr: string;
  metrics_produced: string[];
}

export interface MemoSection {
  id: string;
  title: string;
  content: string;
}

export interface EquityResearchMemo {
  ticker: string;
  company_name: string;
  sector: string;
  headline: string;
  rating: "BUY" | "HOLD" | "SELL";
  current_price_lkr: number;
  target_price_lkr: number;
  upside_pct: number;
  conviction: "HIGH" | "MEDIUM" | "LOW";
  thesis: string;
  sections: MemoSection[];
  generated_at: string;
  model_hub: string;
  model_specialist: string;
  verification_attempts: number;
  llm_mode: string;
}

export interface PipelineEvent {
  event_type:
    | "agent_status"
    | "agent_message"
    | "sandbox_result"
    | "trajectory_ready"
    | "verification_attempt"
    | "token_update"
    | "run_completed"
    | "run_error";
  run_id: string;
  timestamp: string;
  agent_id?: AgentId;
  status?: AgentStatus;
  latency_ms?: number;
  summary: string;
  payload: Record<string, unknown>;
}

export interface RunResult {
  run_id: string;
  ticker: string;
  company_name: string;
  sector: string;
  data_mode: string;
  llm_mode: string;
  sandbox_backend: string;
  cached: boolean;
  inject_error_demo: boolean;
  started_at: string;
  completed_at: string;
  duration_ms: number;
  macro: MacroSnapshot;
  facts: FactEntry[];
  metrics: ComputedMetric[];
  valuation: ValuationResult;
  trajectory: TrajectorySimulation;
  discrepancies: DiscrepancyFlag[];
  sentiment_score: number;
  sentiment_summary: string;
  macro_summary: string;
  risk_summary: string;
  memo: EquityResearchMemo;
  verification_report: VerificationReport;
  verification_history: VerificationReport[];
  sandbox_artifacts: SandboxArtifact[];
  messages: AgentMessage[];
  token_usage: TokenUsage;
  agent_statuses: Record<string, string>;
  agent_outputs: Record<string, string>;
}

export type ProviderId = "claude" | "antigravity" | "openai" | "demo";

export interface ProviderAccountStatus {
  provider: ProviderId;
  display_name: string;
  connected: boolean;
  auth_method: "api_key" | "cli_session" | "oauth" | "local";
  cli_detected: boolean;
  cli_name: string | null;
  cli_binary: string | null;
  available_cli_binaries: string[];
  account_label: string;
  available_models: string[];
  active_role: "hub" | "specialist" | "both" | "none";
}

export interface VerifyCliResponse {
  ok: boolean;
  cli_binary: string;
  message: string;
}

export interface AuthStatusResponse {
  llm_mode: "demo" | "live";
  hub_model: string;
  specialist_model: string;
  providers: ProviderAccountStatus[];
}
