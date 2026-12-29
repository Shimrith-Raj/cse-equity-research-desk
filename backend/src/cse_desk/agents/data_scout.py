"""Agent 1: Data Scout (0 LLM tokens) — builds immutable FactLedger from CSE filings."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.data.repository import data_repository
from cse_desk.models.ledger import FactEntry


async def run_data_scout(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("data_scout", "running", f"Fetching CSE filings for {ctx.ticker}...")

    dataset = await data_repository.get_company_dataset(ctx.ticker, data_mode=ctx.data_mode)
    ctx.dataset = dataset

    p = dataset.profile
    q_curr = dataset.quarters[-1]
    q_yoy = dataset.yoy_comparable
    cite_url = (
        dataset.disclosures[0].url
        if dataset.disclosures
        else f"https://www.cse.lk/pages/company-profile/company-profile.component.html?symbol={p.ticker}"
    )
    src = f"CSE {p.ticker} ({q_curr.fiscal_label})"

    entries = [
        FactEntry(fact_id="FACT_PRICE", source=src, label="Share Price", value=p.share_price_lkr, unit="LKR", period="spot", citation_url=cite_url),
        FactEntry(fact_id="FACT_MKTCAP", source=src, label="Market Cap", value=p.market_cap_lkr_bn, unit="LKR Bn", period="spot", citation_url=cite_url),
        FactEntry(fact_id="FACT_SHARES_M", source=src, label="Shares Outstanding", value=p.shares_outstanding_m, unit="Mn", period="spot", citation_url=cite_url),
        FactEntry(fact_id="FACT_TURNOVER_M", source=src, label="Avg Daily Turnover", value=p.avg_daily_turnover_lkr_m, unit="LKR Mn", period="30D", citation_url=cite_url),
        FactEntry(fact_id="FACT_FREE_FLOAT", source=src, label="Free Float", value=p.free_float_pct, unit="%", period="spot", citation_url=cite_url),
        FactEntry(fact_id="FACT_BETA", source=src, label="Beta vs ASPI", value=p.beta_vs_aspi, unit="x", period="1Y", citation_url=cite_url),
        FactEntry(fact_id="FACT_REV_CURR", source=src, label="Quarterly Revenue", value=q_curr.revenue_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_REV_YOY", source=src, label="Prior-Year Revenue", value=q_yoy.revenue_lkr_bn, unit="LKR Bn", period=q_yoy.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_GP_CURR", source=src, label="Gross Profit", value=q_curr.gross_profit_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_EBIT_CURR", source=src, label="Operating Profit (EBIT)", value=q_curr.operating_profit_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_NI_CURR", source=src, label="Net Income", value=q_curr.net_income_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_NI_YOY", source=src, label="Prior-Year Net Income", value=q_yoy.net_income_lkr_bn, unit="LKR Bn", period=q_yoy.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_EQUITY", source=src, label="Total Equity", value=q_curr.total_equity_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_DEBT", source=src, label="Total Debt", value=q_curr.total_debt_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_CASH", source=src, label="Cash & Equivalents", value=q_curr.cash_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_OCF", source=src, label="Operating Cash Flow", value=q_curr.operating_cash_flow_lkr_bn, unit="LKR Bn", period=q_curr.fiscal_label, citation_url=cite_url),
        FactEntry(fact_id="FACT_EPS_Q", source=src, label="Quarterly EPS", value=q_curr.eps_lkr, unit="LKR", period=q_curr.fiscal_label, citation_url=cite_url),
    ]
    ctx.add_facts(entries)
    ctx.tracker.record_sandbox_savings(1400)  # Avoids stuffing raw PDF/JSON tables into prompts

    live_tag = "live CSE enriched" if dataset.live_quote_enriched else f"{ctx.data_mode} snapshot"
    summary = (
        f"Indexed {len(entries)} FactLedger entries, {len(dataset.price_history)} trading sessions, "
        f"and {len(dataset.disclosures)} disclosures ({live_tag})."
    )
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("data_scout", "verified", summary, latency_ms=latency_ms)

    await ctx.send_message(
        "data_scout",
        "quant_analyst",
        "data",
        f"Sent 4Q statements & balance sheet ({len(entries)} FactIDs)",
        f"FACT_REV_CURR={q_curr.revenue_lkr_bn}, FACT_NI_CURR={q_curr.net_income_lkr_bn}, FACT_DEBT={q_curr.total_debt_lkr_bn}",
        tokens_used=0,
    )
    await ctx.send_message(
        "data_scout",
        "trajectory_simulator",
        "data",
        f"Streamed {len(dataset.price_history)}-day historical trading graph for training",
        f"Latest close: LKR {p.share_price_lkr}, window: {dataset.price_history[0].date}..{dataset.price_history[-1].date}",
        tokens_used=0,
    )
    await ctx.send_message(
        "data_scout",
        "commentary_auditor",
        "data",
        f"Forwarded {len(dataset.management_quotes)} management quotes for audit",
        ", ".join(q.source_doc for q in dataset.management_quotes),
        tokens_used=0,
    )
    await ctx.send_message(
        "data_scout",
        "memo_synthesizer",
        "data",
        f"Registered immutable FactLedger ({len(entries)} verified facts)",
        f"Ticker={p.ticker}, Spot=LKR {p.share_price_lkr}",
        tokens_used=0,
    )
    await ctx.emit_tokens()
