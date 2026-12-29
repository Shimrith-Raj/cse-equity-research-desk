"""Agent 7: Commentary Auditor (Specialist Tier, <=300 tokens) — mgmt claims vs verified actuals."""

from __future__ import annotations

import time
from typing import Literal

from cse_desk.agents.base import RunContext
from cse_desk.models.ledger import DiscrepancyFlag


def _evaluate_claim(metric_id: str, value: float, ticker: str) -> tuple[Literal["aligned", "spin", "contradiction"], str]:
    if metric_id == "METRIC_REV_YOY":
        if value >= 6.0:
            return "aligned", f"Verified revenue growth of {value:+.2f}% YoY confirms management's expansion statement."
        if value >= 0.0:
            return "spin", f"Revenue grew modestly ({value:+.2f}% YoY), softer than management's emphatic framing."
        return "contradiction", f"Revenue contracted {value:+.2f}% YoY, contradicting positive guidance."

    if metric_id == "METRIC_NET_MARGIN_DELTA":
        if value >= 25.0:
            return "aligned", f"Net margin expanded {value:+.0f} bps YoY, corroborating management commentary."
        if value >= -60.0:
            return "spin", f"Net margin shifted {value:+.0f} bps YoY — flat/mildly softer despite optimistic margin-expansion framing."
        return "contradiction", f"Net margin compressed {value:+.0f} bps YoY, directly contradicting claimed expansion."

    if metric_id == "METRIC_DE":
        # Sector-aware leverage threshold
        de_limit = 1.0 if ticker != "LOLC.N0000" else 1.8
        if value <= 0.55:
            return "aligned", f"Verified debt-to-equity of {value:.2f}x supports conservative leverage messaging."
        if value <= de_limit:
            return "spin", f"Debt-to-equity sits at {value:.2f}x — manageable for CSE peers but elevated versus 'minimal leverage' language."
        return "contradiction", f"Debt-to-equity reached {value:.2f}x, contradicting claims of substantial deleveraging or low leverage."

    if metric_id == "METRIC_CASH_CONV":
        if value >= 100.0:
            return "aligned", f"Cash conversion of {value:.1f}% confirms strong operating cash generation."
        if value >= 75.0:
            return "spin", f"Cash conversion of {value:.1f}% trails net income modestly despite strong cash-generation language."
        return "contradiction", f"Cash conversion fell to {value:.1f}%, diverging sharply from earnings."

    return "aligned", f"Verified metric value is {value:.2f}."


async def run_commentary_auditor(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("commentary_auditor", "running", "Cross-checking management quotes against MetricLedger...")

    assert ctx.dataset is not None
    flags: list[DiscrepancyFlag] = []
    compact_checks: list[str] = []

    for q in ctx.dataset.management_quotes:
        metric = ctx.metrics.get(q.target_metric_id)
        if not metric:
            continue
        verdict, explanation = _evaluate_claim(metric.metric_id, metric.value, ctx.ticker)
        flags.append(
            DiscrepancyFlag(
                id=q.id,
                quote=q.quote,
                speaker=q.speaker,
                role=q.role,
                source_doc=q.source_doc,
                claimed_direction=q.claimed_direction,
                actual_metric_id=metric.metric_id,
                actual_value=metric.value,
                actual_unit=metric.unit,
                verdict=verdict,
                explanation=explanation,
            )
        )
        compact_checks.append(f"{q.id}:{verdict} ({metric.metric_id}={metric.value}{metric.unit})")

    # Optional concise specialist synthesis
    fallback = " | ".join(compact_checks)
    summary_note, tok = await ctx.llm.complete_text(
        agent_id="commentary_auditor",
        tier="specialist",
        system_prompt="You are a skeptical equity audit analyst. Summarize management credibility in <=25 words.",
        user_prompt=f"Ticker {ctx.ticker} checks: {fallback}",
        fallback_text=fallback,
        max_tokens=160,
    )

    ctx.discrepancies = flags
    counts = {
        "aligned": sum(1 for f in flags if f.verdict == "aligned"),
        "spin": sum(1 for f in flags if f.verdict == "spin"),
        "contradiction": sum(1 for f in flags if f.verdict == "contradiction"),
    }
    summary = (
        f"Audited {len(flags)} quotes: {counts['aligned']} aligned, "
        f"{counts['spin']} spin, {counts['contradiction']} contradiction."
    )
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("commentary_auditor", "verified", summary, latency_ms=latency_ms)

    await ctx.send_message("commentary_auditor", "risk_advocate", "critique", f"Flagged {counts['spin']} spin & {counts['contradiction']} contradictions", summary_note[:180], tokens_used=tok)
    await ctx.send_message("commentary_auditor", "memo_synthesizer", "critique", summary, "; ".join(compact_checks), tokens_used=tok)
    await ctx.emit_tokens()
