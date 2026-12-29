"""Agent 5: Valuation Modeler (0 LLM tokens) — sandboxed DCF & peer multiple valuation."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.models.ledger import ComputedMetric, ValuationResult
from cse_desk.models.memo import SandboxArtifact

VALUATION_SCRIPT = '''import json

d = INPUT_DATA
price = d["price"]
ttm_eps = d["ttm_eps"]
bvps = d["bvps"]
ttm_ocf = d["ttm_ocf_bn"]
shares_m = d["shares_m"]
beta = d["beta"]
rf = d["tbill_1y_pct"] / 100.0
peer_pe = d["peer_pe"]
peer_pb = d["peer_pb"]
rev_yoy = d["rev_yoy_pct"] / 100.0
de = d["de"]

# Cost of equity (CAPM anchored to CBSL 1Y T-Bill + Sri Lanka ERP 6.5%)
erp = 0.065
ke = rf + beta * erp
# Modest leverage adjustment for WACC blend
debt_weight = min(0.45, max(0.05, de / (1.0 + de)))
kd_after_tax = (rf + 0.025) * 0.70
wacc = max(0.105, min(0.185, (1.0 - debt_weight) * ke + debt_weight * kd_after_tax))

# 5-year FCFE proxy per share (conservatively dampened growth)
fcf_ps = max(0.05, ((ttm_ocf * 0.65) * 1000.0) / shares_m)
g1 = max(0.04, min(0.14, 0.06 + 0.35 * rev_yoy))
tg = 0.045

pv = 0.0
cf = fcf_ps
for yr in range(1, 6):
    cf = cf * (1.0 + g1 * (0.92 ** (yr - 1)))
    pv += cf / ((1.0 + wacc) ** yr)

terminal_val = (cf * (1.0 + tg)) / max(0.03, (wacc - tg))
dcf_per_share = pv + terminal_val / ((1.0 + wacc) ** 5)

peer_pe_val = max(0.0, ttm_eps * peer_pe)
peer_pb_val = max(0.0, bvps * peer_pb)

blended = 0.45 * dcf_per_share + 0.35 * peer_pe_val + 0.20 * peer_pb_val
upside = ((blended - price) / price) * 100.0 if price > 0 else 0.0

if upside >= 12.0:
    rating = "BUY"
elif upside <= -8.0:
    rating = "SELL"
else:
    rating = "HOLD"

print(json.dumps({
    "dcf_fair_value": round(dcf_per_share, 2),
    "peer_pe_value": round(peer_pe_val, 2),
    "peer_pb_value": round(peer_pb_val, 2),
    "blended_target": round(blended, 2),
    "upside_pct": round(upside, 2),
    "wacc_pct": round(wacc * 100.0, 2),
    "terminal_growth_pct": round(tg * 100.0, 2),
    "risk_free_rate_pct": round(rf * 100.0, 2),
    "rating": rating,
}))
'''


async def run_valuation_modeler(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("valuation_modeler", "sandbox", "Running DCF & peer multiple script in sandbox...")

    assert ctx.dataset is not None and ctx.macro is not None
    p = ctx.dataset.profile
    ttm_ocf = sum(q.operating_cash_flow_lkr_bn for q in ctx.dataset.quarters)

    payload = {
        "price": p.share_price_lkr,
        "ttm_eps": ctx.metrics["METRIC_TTM_EPS"].value,
        "bvps": ctx.metrics["METRIC_BVPS"].value,
        "ttm_ocf_bn": ttm_ocf,
        "shares_m": p.shares_outstanding_m,
        "beta": p.beta_vs_aspi,
        "tbill_1y_pct": ctx.macro.tbill_1y_pct,
        "peer_pe": p.peer_pe,
        "peer_pb": p.peer_pb,
        "rev_yoy_pct": ctx.metrics["METRIC_REV_YOY"].value,
        "de": ctx.metrics["METRIC_DE"].value,
    }

    res = await ctx.sandbox.execute(VALUATION_SCRIPT, payload)
    if not res.success:
        await ctx.set_status("valuation_modeler", "failed", f"Sandbox error: {res.stderr}")
        raise RuntimeError(f"Valuation Modeler sandbox failed: {res.stderr}")

    d = res.data
    ctx.valuation = ValuationResult(
        dcf_fair_value_lkr=float(d["dcf_fair_value"]),
        peer_pe_value_lkr=float(d["peer_pe_value"]),
        peer_pb_value_lkr=float(d["peer_pb_value"]),
        blended_target_lkr=float(d["blended_target"]),
        upside_pct=float(d["upside_pct"]),
        wacc_pct=float(d["wacc_pct"]),
        terminal_growth_pct=float(d["terminal_growth_pct"]),
        risk_free_rate_pct=float(d["risk_free_rate_pct"]),
        rating=d["rating"],
    )

    metrics = [
        ComputedMetric(metric_id="METRIC_WACC", name="Estimated WACC", value=float(d["wacc_pct"]), unit="%", formula="CAPM (CBSL 1Y T-bill + 6.5% ERP) blended", python_expr="(1-wd)*ke+wd*kd", source_fact_ids=["FACT_TBILL_1Y", "FACT_BETA"]),
        ComputedMetric(metric_id="METRIC_DCF_VALUE", name="DCF Fair Value", value=float(d["dcf_fair_value"]), unit="LKR", formula="5Y PV(FCFE) + Terminal Value", python_expr="sum(cf/(1+wacc)^t)+tv", source_fact_ids=["FACT_OCF", "FACT_TBILL_1Y"]),
        ComputedMetric(metric_id="METRIC_PEER_PE_VALUE", name="Peer P/E Implied Value", value=float(d["peer_pe_value"]), unit="LKR", formula="TTM EPS * Peer P/E", python_expr="ttm_eps*peer_pe", source_fact_ids=["FACT_EPS_Q"]),
        ComputedMetric(metric_id="METRIC_PEER_PB_VALUE", name="Peer P/B Implied Value", value=float(d["peer_pb_value"]), unit="LKR", formula="BVPS * Peer P/B", python_expr="bvps*peer_pb", source_fact_ids=["FACT_EQUITY", "FACT_SHARES_M"]),
        ComputedMetric(metric_id="METRIC_TARGET_PRICE", name="12M Blended Target Price", value=float(d["blended_target"]), unit="LKR", formula="45% DCF + 35% P/E + 20% P/B", python_expr="0.45*dcf+0.35*pe+0.20*pb", source_fact_ids=["FACT_PRICE", "FACT_OCF"]),
        ComputedMetric(metric_id="METRIC_UPSIDE_PCT", name="Implied Upside / Downside", value=float(d["upside_pct"]), unit="%", formula="(Target - Spot) / Spot", python_expr="((target-price)/price)*100", source_fact_ids=["FACT_PRICE"]),
    ]
    ctx.add_metrics(metrics)
    ctx.tracker.record_sandbox_savings(1200)

    await ctx.add_sandbox_artifact(
        SandboxArtifact(
            agent_id="valuation_modeler",
            title="CBSL-Anchored DCF & Peer Multiples",
            backend=res.backend,
            ast_verified=res.ast_verified,
            success=res.success,
            duration_ms=res.duration_ms,
            code=VALUATION_SCRIPT,
            stdout=res.stdout,
            stderr=res.stderr,
            metrics_produced=[m.metric_id for m in metrics],
        )
    )

    summary = (
        f"Rating: {d['rating']} · Target LKR {d['blended_target']:.2f} "
        f"({d['upside_pct']:+.1f}% vs spot) at WACC {d['wacc_pct']:.2f}%."
    )
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("valuation_modeler", "verified", summary, latency_ms=latency_ms)

    await ctx.send_message("valuation_modeler", "trajectory_simulator", "data", f"Anchored target LKR {d['blended_target']:.2f} ({d['upside_pct']:+.1f}%)", f"WACC={d['wacc_pct']}%, Rating={d['rating']}", 0)
    await ctx.send_message("valuation_modeler", "risk_advocate", "data", f"Flagged DCF sensitivity at WACC {d['wacc_pct']:.2f}%", f"DCF={d['dcf_fair_value']}, PeerPE={d['peer_pe_value']}", 0)
    await ctx.send_message("valuation_modeler", "memo_synthesizer", "analysis", summary, "6 valuation MetricIDs committed", 0)
    await ctx.emit_tokens()
