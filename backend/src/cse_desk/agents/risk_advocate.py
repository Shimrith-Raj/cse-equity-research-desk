"""Agent 8: Risk Advocate (Specialist Tier, <=300 tokens) — bear-case & CSE liquidity stress test."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext


async def run_risk_advocate(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("risk_advocate", "running", "Stress-testing FX, CBSL rates, leverage & CSE liquidity...")

    assert ctx.dataset is not None and ctx.macro is not None and ctx.trajectory is not None
    p = ctx.dataset.profile
    de = ctx.metrics["METRIC_DE"].value
    var95 = ctx.trajectory.var_95_pct
    contradictions = sum(1 for d in ctx.discrepancies if d.verdict == "contradiction")

    liquidity_note = (
        "thin free float increases exit slippage risk"
        if p.free_float_pct < 25.0
        else "adequate institutional liquidity"
    )
    fallback = (
        f"Key downside vectors: (1) Leverage risk at D/E {de:.2f}x under CBSL AWPLR {ctx.macro.awplr_pct:.2f}%; "
        f"(2) {p.fx_revenue_share_pct:.0f}% FX revenue/cost exposure at LKR/USD {ctx.macro.lkr_usd:.2f}; "
        f"(3) Free float {p.free_float_pct:.1f}% ({liquidity_note}); "
        f"(4) Trained 90D VaR95 downside of -{var95:.2f}% with {contradictions} management credibility contradiction(s)."
    )

    risk_text, tok = await ctx.llm.complete_text(
        agent_id="risk_advocate",
        tier="specialist",
        system_prompt="You are a skeptical CSE bear-case risk analyst. List the top 3 concrete risks in <=55 words.",
        user_prompt=(
            f"Ticker={p.ticker}, D/E={de:.2f}x, FX_share={p.fx_revenue_share_pct}%, "
            f"Float={p.free_float_pct}%, Turnover={p.avg_daily_turnover_lkr_m}M LKR, "
            f"VaR95=-{var95:.2f}%, Contradictions={contradictions}, AWPLR={ctx.macro.awplr_pct}%."
        ),
        fallback_text=fallback,
        max_tokens=240,
    )

    ctx.risk_summary = risk_text
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("risk_advocate", "verified", f"Stress test complete · VaR95 -{var95:.2f}%", latency_ms=latency_ms)

    await ctx.send_message(
        "risk_advocate",
        "memo_synthesizer",
        "critique",
        f"Submitted bear-case stress test ({contradictions} mgmt red flag(s), VaR95 -{var95:.2f}%)",
        risk_text[:200],
        tokens_used=tok,
    )
    await ctx.emit_tokens()
