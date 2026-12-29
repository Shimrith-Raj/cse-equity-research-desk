from pydantic import BaseModel, Field


class CompanyProfile(BaseModel):
    ticker: str
    name: str
    sector: str
    sub_sector: str
    share_class: str = "Voting (.N0000)"
    share_price_lkr: float
    previous_close_lkr: float
    shares_outstanding_m: float
    market_cap_lkr_bn: float
    avg_daily_turnover_lkr_m: float
    free_float_pct: float
    beta_vs_aspi: float
    peer_pe: float
    peer_pb: float
    fx_revenue_share_pct: float = 0.0
    rate_sensitivity: str = "moderate"
    tourism_exposure: str = "low"
    description: str


class QuarterlyStatement(BaseModel):
    period: str
    fiscal_label: str
    revenue_lkr_bn: float
    gross_profit_lkr_bn: float
    operating_profit_lkr_bn: float
    net_income_lkr_bn: float
    total_assets_lkr_bn: float
    total_equity_lkr_bn: float
    total_debt_lkr_bn: float
    cash_lkr_bn: float
    operating_cash_flow_lkr_bn: float
    eps_lkr: float
    dividend_per_share_lkr: float = 0.0


class PricePoint(BaseModel):
    date: str
    close: float
    volume: int


class ManagementQuote(BaseModel):
    id: str
    speaker: str
    role: str
    source_doc: str
    quote: str
    topic: str
    claimed_direction: str
    target_metric_id: str


class CSEDisclosure(BaseModel):
    id: str
    date: str
    category: str
    title: str
    summary: str
    url: str


class NewsItem(BaseModel):
    id: str
    date: str
    source: str
    headline: str
    summary: str
    preliminary_tone: float = Field(ge=-1.0, le=1.0)


class MacroSnapshot(BaseModel):
    as_of: str
    source: str
    cbsl_opr_pct: float
    cbsl_sdfr_pct: float
    cbsl_slfr_pct: float
    awplr_pct: float
    tbill_1y_pct: float
    lkr_usd: float
    lkr_usd_yoy_pct: float
    ccpi_inflation_yoy_pct: float
    sltda_monthly_arrivals: int
    sltda_arrivals_yoy_pct: float
    aspi_index: float
    aspi_ytd_pct: float
    sp_sl20_index: float
    tourism_earnings_usd_m: float
    fx_reserves_usd_bn: float


class CompanyDataset(BaseModel):
    profile: CompanyProfile
    quarters: list[QuarterlyStatement]
    yoy_comparable: QuarterlyStatement
    price_history: list[PricePoint]
    disclosures: list[CSEDisclosure]
    news: list[NewsItem]
    management_quotes: list[ManagementQuote]
    data_source_mode: str = "fixture"
    live_quote_enriched: bool = False
