"""Agent 9: Memo Synthesizer (Central Hub Model) — compiles cited institutional equity memo."""

from __future__ import annotations

import time
from typing import Literal

from cse_desk.agents.base import RunContext, utc_now_iso
from cse_desk.models.memo import EquityResearchMemo, MemoSection


def _build_verified_memo(
    ctx: RunContext,
    attempt: int,
    inject_error: bool,
) -> EquityResearchMemo:
    assert ctx.dataset is not None and ctx.macro is not None and ctx.valuation is not None and ctx.trajectory is not None
    p = ctx.dataset.profile
    q = ctx.dataset.quarters[-1]
    m = ctx.metrics
    v = ctx.valuation
    tr = ctx.trajectory

    roe_display = m["METRIC_ROE"].value
    if inject_error:
        # Deliberate numeric error for live self-healing Math Verifier demonstration
        roe_display = round(m["METRIC_ROE"].value + 11.4, 2)

    conviction: Literal["HIGH", "MEDIUM", "LOW"] = (
        "HIGH" if abs(v.upside_pct) >= 18.0 else ("MEDIUM" if abs(v.upside_pct) >= 8.0 else "LOW")
    )

    contradictions = [d for d in ctx.discrepancies if d.verdict == "contradiction"]
    spins = [d for d in ctx.discrepancies if d.verdict == "spin"]

    thesis = (
        f"We assign a {v.rating} rating on {p.name} ({p.ticker}) with a 12-month blended target price of "
        f"LKR {v.blended_target_lkr:.2f} [METRIC_TARGET_PRICE] against the current price of "
        f"LKR {p.share_price_lkr:.2f} [FACT_PRICE], implying {v.upside_pct:+.2f}% [METRIC_UPSIDE_PCT] upside/downside. "
        f"Quarterly revenue reached LKR {q.revenue_lkr_bn:.2f} Bn [FACT_REV_CURR] ({m['METRIC_REV_YOY'].value:+.2f}% [METRIC_REV_YOY] YoY) "
        f"with ROE of {roe_display:.2f}% [METRIC_ROE]."
    )

    sections = [
        MemoSection(
            id="financials",
            title="1. Financial Performance & Margins",
            content=(
                f"In {q.fiscal_label}, {p.ticker} generated revenue of LKR {q.revenue_lkr_bn:.2f} Bn [FACT_REV_CURR], "
                f"expanding {m['METRIC_REV_YOY'].value:+.2f}% [METRIC_REV_YOY] over the prior-year period of "
                f"LKR {ctx.dataset.yoy_comparable.revenue_lkr_bn:.2f} Bn [FACT_REV_YOY]. "
                f"Gross margin stood at {m['METRIC_GROSS_MARGIN'].value:.2f}% [METRIC_GROSS_MARGIN], "
                f"operating margin at {m['METRIC_OP_MARGIN'].value:.2f}% [METRIC_OP_MARGIN], "
                f"and net profit margin at {m['METRIC_NET_MARGIN'].value:.2f}% [METRIC_NET_MARGIN] "
                f"({m['METRIC_NET_MARGIN_DELTA'].value:+.0f} bps [METRIC_NET_MARGIN_DELTA] YoY). "
                f"Net income totaled LKR {q.net_income_lkr_bn:.2f} Bn [FACT_NI_CURR] "
                f"({m['METRIC_NI_YOY'].value:+.2f}% [METRIC_NI_YOY] YoY), with operating cash conversion at "
                f"{m['METRIC_CASH_CONV'].value:.1f}% [METRIC_CASH_CONV]."
            ),
        ),
        MemoSection(
            id="valuation",
            title="2. Valuation, Balance Sheet & Returns",
            content=(
                f"Trading at P/E {m['METRIC_PE'].value:.2f}x [METRIC_PE] and P/B {m['METRIC_PB'].value:.2f}x [METRIC_PB], "
                f"the company delivers {roe_display:.2f}% [METRIC_ROE] ROE on TTM EPS of LKR {m['METRIC_TTM_EPS'].value:.2f} [METRIC_TTM_EPS]. "
                f"Anchored to the CBSL 1Y T-bill yield of {ctx.macro.tbill_1y_pct:.2f}% [FACT_TBILL_1Y], our sandbox DCF yields "
                f"LKR {v.dcf_fair_value_lkr:.2f} [METRIC_DCF_VALUE] at a {v.wacc_pct:.2f}% [METRIC_WACC] WACC. "
                f"Peer P/E implies LKR {v.peer_pe_value_lkr:.2f} [METRIC_PEER_PE_VALUE] and peer P/B implies "
                f"LKR {v.peer_pb_value_lkr:.2f} [METRIC_PEER_PB_VALUE], blending to LKR {v.blended_target_lkr:.2f} [METRIC_TARGET_PRICE]. "
                f"Total debt stands at LKR {q.total_debt_lkr_bn:.2f} Bn [FACT_DEBT] vs. equity of "
                f"LKR {q.total_equity_lkr_bn:.2f} Bn [FACT_EQUITY] (D/E {m['METRIC_DE'].value:.2f}x [METRIC_DE])."
            ),
        ),
        MemoSection(
            id="trajectory",
            title="3. Historical-Graph-Trained Trajectory Forecast",
            content=(
                f"Trained directly on {tr.training_samples} realized CSE return sessions using AR(1) momentum, "
                f"EWMA volatility ({tr.ewma_vol_pct:.2f}% [METRIC_EWMA_VOL]), and empirical residual bootstrap (500 paths), "
                f"the model achieved a holdout walk-forward MAPE of {tr.backtest_mape_pct:.2f}% [METRIC_BACKTEST_MAPE] "
                f"({tr.backtest_directional_acc_pct:.1f}% directional accuracy). "
                f"The 90-day base median sits at LKR {tr.base[-1]:.2f} (Bull LKR {tr.bull[-1]:.2f} / Bear LKR {tr.bear[-1]:.2f}) "
                f"with {tr.prob_above_current_pct:.1f}% [METRIC_PROB_UP] probability of finishing above spot and a 95% VaR of "
                f"{tr.var_95_pct:.2f}% [METRIC_VAR_95]."
            ),
        ),
        MemoSection(
            id="macro_news",
            title="4. Macro Regime & Sentiment",
            content=(
                f"Sri Lanka's macro backdrop features CBSL OPR at {ctx.macro.cbsl_opr_pct:.2f}% [FACT_CBSL_OPR], "
                f"AWPLR at {ctx.macro.awplr_pct:.2f}% [FACT_AWPLR], CCPI inflation at {ctx.macro.ccpi_inflation_yoy_pct:.1f}% [FACT_CCPI], "
                f"LKR/USD at {ctx.macro.lkr_usd:.2f} [FACT_LKR_USD], and SLTDA arrivals growing "
                f"{ctx.macro.sltda_arrivals_yoy_pct:.1f}% [FACT_TOURISM_YOY] YoY. "
                f"Local news sentiment scored {ctx.sentiment_score:+.2f}: {ctx.sentiment_summary}"
            ),
        ),
        MemoSection(
            id="credibility_risks",
            title="5. Management Credibility & Key Risks",
            content=(
                f"Our Commentary Auditor flagged {len(contradictions)} contradiction(s) and {len(spins)} spin statement(s) "
                f"across {len(ctx.discrepancies)} management disclosures. "
                f"Free float sits at {p.free_float_pct:.1f}% [FACT_FREE_FLOAT] with average daily turnover of "
                f"LKR {p.avg_daily_turnover_lkr_m:.1f} Mn [FACT_TURNOVER_M]. "
                f"Risk synthesis: {ctx.risk_summary}"
            ),
        ),
    ]

    return EquityResearchMemo(
        ticker=p.ticker,
        company_name=p.name,
        sector=p.sector,
        headline=f"{v.rating} {p.ticker}: Target LKR {v.blended_target_lkr:.2f} ({v.upside_pct:+.1f}%) — {tr.backtest_mape_pct:.2f}% Backtest MAPE",
        rating=v.rating,
        current_price_lkr=p.share_price_lkr,
        target_price_lkr=v.blended_target_lkr,
        upside_pct=v.upside_pct,
        conviction=conviction,
        thesis=thesis,
        sections=sections,
        generated_at=utc_now_iso(),
        model_hub=ctx.llm.model_for_tier("hub"),
        model_specialist=ctx.llm.model_for_tier("specialist"),
        verification_attempts=attempt,
        llm_mode=ctx.llm.mode,
    )


async def run_memo_synthesizer(
    ctx: RunContext,
    attempt: int = 1,
    verification_feedback: list[str] | None = None,
) -> EquityResearchMemo:
    started = time.perf_counter()
    inject_now = ctx.inject_error_demo and attempt == 1
    status_label = (
        f"Synthesizing draft #{attempt} (self-healing feedback applied)..."
        if verification_feedback
        else f"Hub model synthesizing 8 agent digests into cited memo (attempt #{attempt})..."
    )
    await ctx.set_status("memo_synthesizer", "retrying" if verification_feedback else "running", status_label)

    draft = _build_verified_memo(ctx, attempt=attempt, inject_error=inject_now)

    # Compact hub prompt keeping token usage ultra-lean
    feedback_str = f"FIX THESE NUMERIC ERRORS: {'; '.join(verification_feedback)}" if verification_feedback else ""
    compact_prompt = (
        f"Ticker={ctx.ticker} | Facts={ctx.compact_fact_digest()} | "
        f"Metrics={ctx.compact_metric_digest()} | Sentiment={ctx.sentiment_score} | "
        f"Risks={ctx.risk_summary[:180]} {feedback_str}"
    )

    # Execute LLM call only for polished thesis when live mode is active; preserve exact numeric citations
    thesis_out, tok = await ctx.llm.complete_text(
        agent_id="memo_synthesizer",
        tier="hub",
        system_prompt=(
            "You are the Chief Equity Research Strategist for a CSE hedge fund desk. "
            "Write a crisp 2-sentence institutional thesis preserving EVERY inline [FACT_*] and [METRIC_*] tag verbatim."
        ),
        user_prompt=compact_prompt,
        fallback_text=draft.thesis,
        max_tokens=320,
    )
    if not inject_now and ctx.llm.mode == "live" and "[" in thesis_out:
        draft.thesis = thesis_out

    ctx.memo = draft
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status(
        "memo_synthesizer",
        "running",
        f"Draft #{attempt} sent to Math Verifier ({'simulated error injected' if inject_now else 'clean synthesis'}).",
        latency_ms=latency_ms,
    )
    await ctx.send_message(
        "memo_synthesizer",
        "math_verifier",
        "synthesis",
        f"Submitted memo draft #{attempt} for zero-hallucination numeric audit",
        f"Rating={draft.rating}, Target=LKR {draft.target_price_lkr:.2f}",
        tokens_used=tok,
    )
    await ctx.emit_tokens()
    return draft
