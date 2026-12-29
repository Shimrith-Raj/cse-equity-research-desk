from typing import Any, Literal

from pydantic import BaseModel, Field


class FactEntry(BaseModel):
    fact_id: str
    source: str
    label: str
    value: float
    unit: str
    period: str
    citation_url: str = ""


class ComputedMetric(BaseModel):
    metric_id: str
    name: str
    value: float
    unit: str
    formula: str
    python_expr: str
    source_fact_ids: list[str] = Field(default_factory=list)


class ValuationResult(BaseModel):
    dcf_fair_value_lkr: float
    peer_pe_value_lkr: float
    peer_pb_value_lkr: float
    blended_target_lkr: float
    upside_pct: float
    wacc_pct: float
    terminal_growth_pct: float
    risk_free_rate_pct: float
    rating: Literal["BUY", "HOLD", "SELL"]


class TrajectorySimulation(BaseModel):
    model: str = "AR(1) + EWMA + Empirical Residual Bootstrap (Trained on Historical Graph, 500 paths)"
    paths_simulated: int = 500
    horizon_days: int = 90
    current_price_lkr: float
    historical_dates: list[str]
    historical_prices: list[float]
    forecast_dates: list[str]
    bull: list[float]
    base: list[float]
    bear: list[float]
    p10: list[float]
    p25: list[float]
    p50: list[float]
    p75: list[float]
    p90: list[float]
    annualized_vol_pct: float
    annualized_drift_pct: float
    var_95_pct: float
    support_level: float
    resistance_level: float
    prob_above_current_pct: float
    prob_hit_target_pct: float
    target_price_lkr: float
    training_samples: int = 0
    ar1_phi: float = 0.0
    ewma_vol_pct: float = 0.0
    up_regime_persistence_pct: float = 50.0
    backtest_mape_pct: float = 0.0
    backtest_directional_acc_pct: float = 50.0
    backtest_dates: list[str] = Field(default_factory=list)
    backtest_predicted: list[float] = Field(default_factory=list)
    data_source_label: str = "Hybrid CSE Trading Graph"
    equation_summary: str = ""
    sample_paths: list[list[float]] = Field(default_factory=list)
    feature_contributions: list[dict[str, Any]] = Field(default_factory=list)
    training_steps: list[dict[str, str]] = Field(default_factory=list)


class DiscrepancyFlag(BaseModel):
    id: str
    quote: str
    speaker: str
    role: str
    source_doc: str
    claimed_direction: str
    actual_metric_id: str
    actual_value: float
    actual_unit: str
    verdict: Literal["aligned", "spin", "contradiction"]
    explanation: str


class NumericClaimAudit(BaseModel):
    raw_text: str
    parsed_value: float | None = None
    cited_id: str | None = None
    expected_value: float | None = None
    relative_error_pct: float | None = None
    status: Literal["verified", "mismatch", "uncited"]
    note: str = ""


class VerificationReport(BaseModel):
    passed: bool
    pass_rate_pct: float
    attempt: int
    total_claims: int
    verified_count: int
    mismatch_count: int
    uncited_count: int
    claims: list[NumericClaimAudit] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
