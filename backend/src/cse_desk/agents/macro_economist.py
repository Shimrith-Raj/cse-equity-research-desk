"""Agent 2: Macro Economist (0 LLM tokens deterministic) — CBSL, LKR/USD & SLTDA macro."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.data.repository import data_repository
from cse_desk.models.ledger import FactEntry


async def run_macro_economist(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("macro_economist", "running", "Pulling CBSL policy rates, FX & SLTDA tourism...")

    macro = await data_repository.get_macro(data_mode=ctx.data_mode)
    ctx.macro = macro

    entries = [
        FactEntry(fact_id="FACT_CBSL_OPR", source="CBSL", label="CBSL Overnight Policy Rate", value=macro.cbsl_opr_pct, unit="%", period=macro.as_of),
        FactEntry(fact_id="FACT_AWPLR", source="CBSL", label="Average Weighted Prime Lending Rate", value=macro.awplr_pct, unit="%", period=macro.as_of),
        FactEntry(fact_id="FACT_TBILL_1Y", source="CBSL", label="1Y Treasury Bill Yield", value=macro.tbill_1y_pct, unit="%", period=macro.as_of),
        FactEntry(fact_id="FACT_LKR_USD", source="CBSL/FX", label="LKR/USD Spot Rate", value=macro.lkr_usd, unit="LKR", period=macro.as_of),
        FactEntry(fact_id="FACT_CCPI", source="DCS/CBSL", label="CCPI Inflation YoY", value=macro.ccpi_inflation_yoy_pct, unit="%", period=macro.as_of),
        FactEntry(fact_id="FACT_TOURISM_ARRIVALS", source="SLTDA", label="Monthly Tourist Arrivals", value=float(macro.sltda_monthly_arrivals), unit="visitors", period=macro.as_of),
        FactEntry(fact_id="FACT_TOURISM_YOY", source="SLTDA", label="Tourist Arrivals YoY", value=macro.sltda_arrivals_yoy_pct, unit="%", period=macro.as_of),
        FactEntry(fact_id="FACT_ASPI", source="CSE", label="ASPI Index", value=macro.aspi_index, unit="pts", period=macro.as_of),
    ]
    ctx.add_facts(entries)
    ctx.tracker.record_sandbox_savings(750)

    stance = "accommodative" if macro.cbsl_opr_pct <= 8.5 else "restrictive"
    ctx.macro_summary = (
        f"CBSL maintains an {stance} monetary stance (OPR {macro.cbsl_opr_pct:.2f}%, AWPLR {macro.awplr_pct:.2f}%, "
        f"1Y T-bill {macro.tbill_1y_pct:.2f}%) with tame CCPI inflation at {macro.ccpi_inflation_yoy_pct:.1f}% YoY. "
        f"LKR/USD stands at {macro.lkr_usd:.2f} ({macro.lkr_usd_yoy_pct:+.1f}% YoY) alongside "
        f"{macro.sltda_monthly_arrivals:,} monthly tourist arrivals (+{macro.sltda_arrivals_yoy_pct:.1f}% YoY) and ASPI {macro.aspi_index:,.1f}."
    )

    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("macro_economist", "verified", ctx.macro_summary, latency_ms=latency_ms)

    await ctx.send_message(
        "macro_economist",
        "valuation_modeler",
        "data",
        f"Provided risk-free rate (1Y T-bill {macro.tbill_1y_pct:.2f}%) for WACC",
        f"OPR={macro.cbsl_opr_pct}%, AWPLR={macro.awplr_pct}%, T-Bill={macro.tbill_1y_pct}%",
        tokens_used=0,
    )
    await ctx.send_message(
        "macro_economist",
        "risk_advocate",
        "analysis",
        f"Flagged FX spot LKR/USD {macro.lkr_usd:.2f} & tourism tailwind +{macro.sltda_arrivals_yoy_pct:.1f}%",
        f"FX reserves USD {macro.fx_reserves_usd_bn} Bn",
        tokens_used=0,
    )
    await ctx.send_message(
        "macro_economist",
        "memo_synthesizer",
        "analysis",
        "Delivered Sri Lanka macro regime digest (CBSL + SLTDA + ASPI)",
        ctx.macro_summary[:180],
        tokens_used=0,
    )
    await ctx.emit_tokens()
