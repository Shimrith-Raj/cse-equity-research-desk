"""Agent 4: Quant Analyst (0 LLM tokens) — executes AST-guarded Python ratio script in sandbox."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.models.ledger import ComputedMetric
from cse_desk.models.memo import SandboxArtifact

QUANT_SCRIPT = '''import json

d = INPUT_DATA
q_list = d["quarters"]
q = q_list[-1]
q_yoy = d["yoy"]
price = d["price"]
shares_m = d["shares_m"]

# Annualized TTM figures from 4 consecutive quarters
ttm_ni = sum(x["net_income_lkr_bn"] for x in q_list)
ttm_rev = sum(x["revenue_lkr_bn"] for x in q_list)
ttm_eps = sum(x["eps_lkr"] for x in q_list)
avg_equity = sum(x["total_equity_lkr_bn"] for x in q_list) / len(q_list)

bvps = (q["total_equity_lkr_bn"] * 1000.0) / shares_m
roe = (ttm_ni / avg_equity) * 100.0 if avg_equity else 0.0
pe = price / ttm_eps if ttm_eps > 0 else 0.0
pb = price / bvps if bvps > 0 else 0.0
debt_to_equity = q["total_debt_lkr_bn"] / q["total_equity_lkr_bn"] if q["total_equity_lkr_bn"] else 0.0

gross_margin = (q["gross_profit_lkr_bn"] / q["revenue_lkr_bn"]) * 100.0 if q["revenue_lkr_bn"] else 0.0
op_margin = (q["operating_profit_lkr_bn"] / q["revenue_lkr_bn"]) * 100.0 if q["revenue_lkr_bn"] else 0.0
net_margin = (q["net_income_lkr_bn"] / q["revenue_lkr_bn"]) * 100.0 if q["revenue_lkr_bn"] else 0.0
yoy_net_margin = (q_yoy["net_income_lkr_bn"] / q_yoy["revenue_lkr_bn"]) * 100.0 if q_yoy["revenue_lkr_bn"] else 0.0
net_margin_delta_bps = (net_margin - yoy_net_margin) * 100.0

rev_yoy = ((q["revenue_lkr_bn"] - q_yoy["revenue_lkr_bn"]) / q_yoy["revenue_lkr_bn"]) * 100.0 if q_yoy["revenue_lkr_bn"] else 0.0
ni_yoy = ((q["net_income_lkr_bn"] - q_yoy["net_income_lkr_bn"]) / abs(q_yoy["net_income_lkr_bn"])) * 100.0 if q_yoy["net_income_lkr_bn"] else 0.0
cash_conv = (q["operating_cash_flow_lkr_bn"] / q["net_income_lkr_bn"]) * 100.0 if q["net_income_lkr_bn"] else 0.0

out = {
    "ttm_eps": round(ttm_eps, 2),
    "ttm_rev_bn": round(ttm_rev, 2),
    "ttm_ni_bn": round(ttm_ni, 2),
    "bvps": round(bvps, 2),
    "roe": round(roe, 2),
    "pe": round(pe, 2),
    "pb": round(pb, 2),
    "de": round(debt_to_equity, 2),
    "gross_margin": round(gross_margin, 2),
    "op_margin": round(op_margin, 2),
    "net_margin": round(net_margin, 2),
    "net_margin_delta_bps": round(net_margin_delta_bps, 0),
    "rev_yoy": round(rev_yoy, 2),
    "ni_yoy": round(ni_yoy, 2),
    "cash_conv": round(cash_conv, 1),
}
print(json.dumps(out))
'''


async def run_quant_analyst(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("quant_analyst", "sandbox", "Executing AST-guarded financial ratio script...")

    assert ctx.dataset is not None
    p = ctx.dataset.profile
    payload = {
        "quarters": [q.model_dump() for q in ctx.dataset.quarters],
        "yoy": ctx.dataset.yoy_comparable.model_dump(),
        "price": p.share_price_lkr,
        "shares_m": p.shares_outstanding_m,
    }
    res = await ctx.sandbox.execute(QUANT_SCRIPT, payload)
    if not res.success:
        await ctx.set_status("quant_analyst", "failed", f"Sandbox error: {res.stderr}")
        raise RuntimeError(f"Quant Analyst sandbox failed: {res.stderr}")

    d = res.data
    metrics = [
        ComputedMetric(metric_id="METRIC_TTM_EPS", name="TTM EPS", value=float(d["ttm_eps"]), unit="LKR", formula="sum(4Q EPS)", python_expr="sum(q.eps_lkr)", source_fact_ids=["FACT_EPS_Q"]),
        ComputedMetric(metric_id="METRIC_BVPS", name="Book Value / Share", value=float(d["bvps"]), unit="LKR", formula="Equity / Shares", python_expr="(equity*1000)/shares_m", source_fact_ids=["FACT_EQUITY", "FACT_SHARES_M"]),
        ComputedMetric(metric_id="METRIC_ROE", name="Return on Equity (ROE)", value=float(d["roe"]), unit="%", formula="TTM Net Income / Avg Equity", python_expr="(ttm_ni/avg_equity)*100", source_fact_ids=["FACT_NI_CURR", "FACT_EQUITY"]),
        ComputedMetric(metric_id="METRIC_PE", name="P/E Ratio (TTM)", value=float(d["pe"]), unit="x", formula="Price / TTM EPS", python_expr="price/ttm_eps", source_fact_ids=["FACT_PRICE", "FACT_EPS_Q"]),
        ComputedMetric(metric_id="METRIC_PB", name="P/B Ratio", value=float(d["pb"]), unit="x", formula="Price / BVPS", python_expr="price/bvps", source_fact_ids=["FACT_PRICE", "FACT_EQUITY"]),
        ComputedMetric(metric_id="METRIC_DE", name="Debt-to-Equity", value=float(d["de"]), unit="x", formula="Total Debt / Total Equity", python_expr="debt/equity", source_fact_ids=["FACT_DEBT", "FACT_EQUITY"]),
        ComputedMetric(metric_id="METRIC_GROSS_MARGIN", name="Gross Margin", value=float(d["gross_margin"]), unit="%", formula="Gross Profit / Revenue", python_expr="(gp/rev)*100", source_fact_ids=["FACT_GP_CURR", "FACT_REV_CURR"]),
        ComputedMetric(metric_id="METRIC_OP_MARGIN", name="Operating Margin", value=float(d["op_margin"]), unit="%", formula="EBIT / Revenue", python_expr="(ebit/rev)*100", source_fact_ids=["FACT_EBIT_CURR", "FACT_REV_CURR"]),
        ComputedMetric(metric_id="METRIC_NET_MARGIN", name="Net Profit Margin", value=float(d["net_margin"]), unit="%", formula="Net Income / Revenue", python_expr="(ni/rev)*100", source_fact_ids=["FACT_NI_CURR", "FACT_REV_CURR"]),
        ComputedMetric(metric_id="METRIC_NET_MARGIN_DELTA", name="Net Margin YoY Change", value=float(d["net_margin_delta_bps"]), unit="bps", formula="(NM_curr - NM_yoy) * 100", python_expr="(net_margin-yoy_net_margin)*100", source_fact_ids=["FACT_NI_CURR", "FACT_REV_CURR", "FACT_NI_YOY", "FACT_REV_YOY"]),
        ComputedMetric(metric_id="METRIC_REV_YOY", name="Revenue Growth YoY", value=float(d["rev_yoy"]), unit="%", formula="(Rev_curr - Rev_yoy) / Rev_yoy", python_expr="((rev-rev_yoy)/rev_yoy)*100", source_fact_ids=["FACT_REV_CURR", "FACT_REV_YOY"]),
        ComputedMetric(metric_id="METRIC_NI_YOY", name="Net Income Growth YoY", value=float(d["ni_yoy"]), unit="%", formula="(NI_curr - NI_yoy) / |NI_yoy|", python_expr="((ni-ni_yoy)/abs(ni_yoy))*100", source_fact_ids=["FACT_NI_CURR", "FACT_NI_YOY"]),
        ComputedMetric(metric_id="METRIC_CASH_CONV", name="Cash Conversion Ratio", value=float(d["cash_conv"]), unit="%", formula="OCF / Net Income", python_expr="(ocf/ni)*100", source_fact_ids=["FACT_OCF", "FACT_NI_CURR"]),
    ]
    ctx.add_metrics(metrics)
    ctx.tracker.record_sandbox_savings(1800)

    await ctx.add_sandbox_artifact(
        SandboxArtifact(
            agent_id="quant_analyst",
            title="Financial Ratios & YoY Margin Audit",
            backend=res.backend,
            ast_verified=res.ast_verified,
            success=res.success,
            duration_ms=res.duration_ms,
            code=QUANT_SCRIPT,
            stdout=res.stdout,
            stderr=res.stderr,
            metrics_produced=[m.metric_id for m in metrics],
        )
    )

    summary = (
        f"Computed {len(metrics)} verified metrics in {res.duration_ms:.0f} ms: "
        f"ROE {d['roe']:.2f}%, P/E {d['pe']:.2f}x, D/E {d['de']:.2f}x, Rev YoY {d['rev_yoy']:+.2f}%."
    )
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("quant_analyst", "verified", summary, latency_ms=latency_ms)

    await ctx.send_message("quant_analyst", "valuation_modeler", "data", f"Passed TTM EPS ({d['ttm_eps']}), BVPS ({d['bvps']}), ROE ({d['roe']}%)", f"P/E={d['pe']}x, P/B={d['pb']}x", 0)
    await ctx.send_message("quant_analyst", "commentary_auditor", "data", f"Sent actuals: Rev YoY {d['rev_yoy']:+.1f}%, NM Δ {d['net_margin_delta_bps']:+.0f} bps, D/E {d['de']:.2f}x", "Ready for management cross-check", 0)
    await ctx.send_message("quant_analyst", "risk_advocate", "data", f"Shared leverage D/E={d['de']:.2f}x & cash conversion {d['cash_conv']:.1f}%", "Balance sheet stress input", 0)
    await ctx.send_message("quant_analyst", "memo_synthesizer", "data", f"Committed {len(metrics)} verified MetricIDs to MetricLedger", summary, 0)
    await ctx.emit_tokens()
