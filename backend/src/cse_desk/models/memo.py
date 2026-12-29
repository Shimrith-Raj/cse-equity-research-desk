from typing import Any, Literal

from pydantic import BaseModel, Field

from cse_desk.models.financial import MacroSnapshot
from cse_desk.models.ledger import (
    ComputedMetric,
    DiscrepancyFlag,
    FactEntry,
    TrajectorySimulation,
    ValuationResult,
    VerificationReport,
)

AgentId = Literal[
    "data_scout",
    "macro_economist",
    "news_sentiment",
    "quant_analyst",
    "valuation_modeler",
    "trajectory_simulator",
    "commentary_auditor",
    "risk_advocate",
    "memo_synthesizer",
    "math_verifier",
]

AgentStatus = Literal["idle", "running", "sandbox", "verified", "retrying", "failed"]

AGENT_METADATA: dict[AgentId, dict[str, str]] = {
    "data_scout": {
        "name": "Data Scout",
        "role": "CSE filings & FactLedger ingestion",
        "tier": "deterministic",
    },
    "macro_economist": {
        "name": "Macro Economist",
        "role": "CBSL rates, LKR/USD & SLTDA tourism",
        "tier": "deterministic",
    },
    "news_sentiment": {
        "name": "News Sentiment",
        "role": "Corporate disclosures & tone scoring",
        "tier": "specialist",
    },
    "quant_analyst": {
        "name": "Quant Analyst",
        "role": "AST sandbox financial ratios",
        "tier": "sandbox",
    },
    "valuation_modeler": {
        "name": "Valuation Modeler",
        "role": "Sandbox DCF & peer multiples",
        "tier": "sandbox",
    },
    "trajectory_simulator": {
        "name": "Trajectory Simulator",
        "role": "500-path GBM Monte Carlo fan chart",
        "tier": "sandbox",
    },
    "commentary_auditor": {
        "name": "Commentary Auditor",
        "role": "Management claims vs. actuals",
        "tier": "specialist",
    },
    "risk_advocate": {
        "name": "Risk Advocate",
        "role": "Bear-case & CSE liquidity stress test",
        "tier": "specialist",
    },
    "memo_synthesizer": {
        "name": "Memo Synthesizer",
        "role": "Central Hub Model & cited memo writer",
        "tier": "hub",
    },
    "math_verifier": {
        "name": "Math Verifier",
        "role": "Zero-hallucination claim audit loop",
        "tier": "deterministic",
    },
}


class AgentMessage(BaseModel):
    id: str
    from_agent: AgentId
    to_agent: AgentId
    kind: Literal["data", "analysis", "critique", "synthesis", "audit_feedback"]
    summary: str
    payload_preview: str = ""
    tokens_used: int = 0
    timestamp: str


class TokenUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    estimated_cost_usd: float = 0.0
    tokens_saved_by_sandbox: int = 0
    by_agent: dict[str, int] = Field(default_factory=dict)


class SandboxArtifact(BaseModel):
    agent_id: AgentId
    title: str
    backend: str
    ast_verified: bool = True
    success: bool
    duration_ms: float
    code: str
    stdout: str
    stderr: str = ""
    metrics_produced: list[str] = Field(default_factory=list)


class MemoSection(BaseModel):
    id: str
    title: str
    content: str


class EquityResearchMemo(BaseModel):
    ticker: str
    company_name: str
    sector: str
    headline: str
    rating: Literal["BUY", "HOLD", "SELL"]
    current_price_lkr: float
    target_price_lkr: float
    upside_pct: float
    conviction: Literal["HIGH", "MEDIUM", "LOW"]
    thesis: str
    sections: list[MemoSection]
    generated_at: str
    model_hub: str
    model_specialist: str
    verification_attempts: int = 1
    llm_mode: str = "demo"


class PipelineEvent(BaseModel):
    event_type: Literal[
        "agent_status",
        "agent_message",
        "sandbox_result",
        "trajectory_ready",
        "verification_attempt",
        "token_update",
        "run_completed",
        "run_error",
    ]
    run_id: str
    timestamp: str
    agent_id: AgentId | None = None
    status: AgentStatus | None = None
    latency_ms: float | None = None
    summary: str = ""
    payload: dict[str, Any] = Field(default_factory=dict)


class RunResult(BaseModel):
    run_id: str
    ticker: str
    company_name: str
    sector: str
    data_mode: str
    llm_mode: str
    sandbox_backend: str
    cached: bool = False
    inject_error_demo: bool = False
    started_at: str
    completed_at: str
    duration_ms: float
    macro: MacroSnapshot
    facts: list[FactEntry]
    metrics: list[ComputedMetric]
    valuation: ValuationResult
    trajectory: TrajectorySimulation
    discrepancies: list[DiscrepancyFlag]
    sentiment_score: float
    sentiment_summary: str
    macro_summary: str
    risk_summary: str
    memo: EquityResearchMemo
    verification_report: VerificationReport
    verification_history: list[VerificationReport] = Field(default_factory=list)
    sandbox_artifacts: list[SandboxArtifact] = Field(default_factory=list)
    messages: list[AgentMessage] = Field(default_factory=list)
    token_usage: TokenUsage = Field(default_factory=TokenUsage)
    agent_statuses: dict[str, str] = Field(default_factory=dict)
    agent_outputs: dict[str, str] = Field(default_factory=dict)
