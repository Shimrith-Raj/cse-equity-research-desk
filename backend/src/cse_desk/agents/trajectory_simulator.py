"""Agent 6: Trajectory Simulator (0 LLM tokens) — trains AR(1) + EWMA + Markov residual bootstrap on historical trading graph."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.models.ledger import ComputedMetric, TrajectorySimulation
from cse_desk.models.memo import PipelineEvent, SandboxArtifact

TRAJECTORY_SCRIPT = '''import datetime
import json
import math
import random
import statistics

d = INPUT_DATA
dates = d["dates"]
prices = [float(x) for x in d["prices"]]
current_price = float(d["current_price"])
target_price = float(d["target_price"])
sentiment = float(d["sentiment"])
horizon = int(d["horizon_days"])
n_paths = int(d["n_paths"])
seed = int(d["seed"])

def fit_ar1_ewma_markov(ret_series):
    # Closed-form OLS AR(1): r_t = alpha + phi * r_{t-1} + eps_t
    xs = ret_series[:-1]
    ys = ret_series[1:]
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den = sum((x - mx) ** 2 for x in xs)
    phi = num / den if den > 1e-12 else 0.0
    phi = max(-0.45, min(0.45, phi))
    alpha = my - phi * mx
    residuals = [y - (alpha + phi * x) for x, y in zip(xs, ys)]

    # RiskMetrics EWMA volatility (lambda = 0.94)
    lam = 0.94
    var_t = statistics.pvariance(ret_series) if len(ret_series) > 1 else 0.0001
    for r in ret_series:
        var_t = lam * var_t + (1.0 - lam) * (r ** 2)
    ewma_sigma = math.sqrt(max(var_t, 1e-8))

    # 2-state Markov regime transitions (up: r>=0, down: r<0)
    up_to_up = 0
    up_total = 0
    dn_to_dn = 0
    dn_total = 0
    for a, b in zip(ret_series[:-1], ret_series[1:]):
        if a >= 0:
            up_total += 1
            if b >= 0:
                up_to_up += 1
        else:
            dn_total += 1
            if b < 0:
                dn_to_dn += 1
    p_uu = (up_to_up + 1.0) / (up_total + 2.0)
    p_dd = (dn_to_dn + 1.0) / (dn_total + 2.0)
    return alpha, phi, residuals, ewma_sigma, p_uu, p_dd

def pct_val(sorted_vals, q):
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * q
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)

# 1. Extract daily log-returns from historical trading graph
rets = [math.log(prices[i] / prices[i - 1]) for i in range(1, len(prices)) if prices[i - 1] > 0 and prices[i] > 0]
if len(rets) < 12:
    rets = [0.001, -0.001] * 10

# 2. 80/20 train / holdout walk-forward backtest
split_idx = max(10, int(len(rets) * 0.8))
train_rets = rets[:split_idx]
alpha_bt, phi_bt, _, _, _, _ = fit_ar1_ewma_markov(train_rets)

bt_dates = []
bt_preds = []
abs_pct_errs = []
dir_hits = 0
dir_total = 0
for i in range(split_idx, len(rets)):
    prev_r = rets[i - 1]
    pred_r = alpha_bt + phi_bt * prev_r
    prev_p = prices[i]
    actual_p = prices[i + 1]
    pred_p = prev_p * math.exp(pred_r)
    bt_dates.append(dates[i + 1])
    bt_preds.append(round(pred_p, 2))
    if actual_p > 0:
        abs_pct_errs.append(abs(pred_p - actual_p) / actual_p * 100.0)
    if (pred_r >= 0 and rets[i] >= 0) or (pred_r < 0 and rets[i] < 0):
        dir_hits += 1
    dir_total += 1

bt_mape = sum(abs_pct_errs) / len(abs_pct_errs) if abs_pct_errs else 0.0
bt_dir_acc = (dir_hits / dir_total) * 100.0 if dir_total > 0 else 50.0

# 3. Re-fit on 100% of historical trading data for live projection
alpha, phi, residuals, ewma_sigma, p_uu, p_dd = fit_ar1_ewma_markov(rets)
hist_sigma = math.sqrt(statistics.pvariance(rets)) if len(rets) > 1 else ewma_sigma
ann_vol = hist_sigma * math.sqrt(252.0) * 100.0
ewma_ann_vol = ewma_sigma * math.sqrt(252.0) * 100.0

# Drift attribution components (annualized %)
hist_ann_drift = (sum(rets) / len(rets)) * 252.0
val_gap = math.log(max(0.2, target_price / max(0.01, current_price)))
val_ann_pull = max(-0.20, min(0.25, val_gap * 0.45))
sent_ann_adj = sentiment * 0.06
vol_drag = -0.5 * (ewma_sigma ** 2) * 252.0
blended_ann_drift = 0.45 * hist_ann_drift + val_ann_pull + sent_ann_adj
daily_anchor_drift = blended_ann_drift / 252.0

# 4. Seeded 500-path Empirical Residual Bootstrap simulation
rng = random.Random(seed)
paths = []
last_r = rets[-1]
up_resids = [r for r in residuals if r >= 0] or residuals
dn_resids = [r for r in residuals if r < 0] or residuals

for _ in range(n_paths):
    p = current_price
    r_prev = last_r
    regime_up = r_prev >= 0
    path = [round(p, 2)]
    for _day in range(horizon):
        if regime_up:
            regime_up = rng.random() < p_uu
            eps = rng.choice(up_resids) if rng.random() < 0.62 else rng.choice(residuals)
        else:
            regime_up = rng.random() >= p_dd
            eps = rng.choice(dn_resids) if rng.random() < 0.62 else rng.choice(residuals)
        # Combine AR(1) momentum, valuation/sentiment drift anchor, and empirical residual
        r_sim = 0.55 * (alpha + phi * r_prev) + 0.45 * daily_anchor_drift + eps * 0.90
        r_sim = max(-0.08, min(0.08, r_sim))
        p = max(0.1, p * math.exp(r_sim))
        r_prev = r_sim
        path.append(round(p, 2))
    paths.append(path)

# Generate forward weekday dates
last_dt = datetime.date.fromisoformat(dates[-1])
f_dates = [dates[-1]]
cur_dt = last_dt
while len(f_dates) <= horizon:
    cur_dt = cur_dt + datetime.timedelta(days=1)
    if cur_dt.weekday() < 5:
        f_dates.append(cur_dt.isoformat())

p10, p25, p50, p75, p90 = [], [], [], [], []
bull, base, bear = [], [], []
for t in range(horizon + 1):
    col = sorted(path[t] for path in paths)
    v10 = round(pct_val(col, 0.10), 2)
    v25 = round(pct_val(col, 0.25), 2)
    v50 = round(pct_val(col, 0.50), 2)
    v75 = round(pct_val(col, 0.75), 2)
    v90 = round(pct_val(col, 0.90), 2)
    p10.append(v10)
    p25.append(v25)
    p50.append(v50)
    p75.append(v75)
    p90.append(v90)
    bull.append(round(pct_val(col, 0.85), 2))
    base.append(v50)
    bear.append(round(pct_val(col, 0.15), 2))

terminal_returns = sorted(((path[-1] - current_price) / current_price) * 100.0 for path in paths)
var_95 = round(abs(min(0.0, pct_val(terminal_returns, 0.05))), 2)
prob_above = round((sum(1 for path in paths if path[-1] > current_price) / n_paths) * 100.0, 1)
prob_target = round((sum(1 for path in paths if max(path) >= target_price) / n_paths) * 100.0, 1)

recent_20 = sorted(prices[-20:])
support = round(pct_val(recent_20, 0.15), 2)
resistance = round(pct_val(recent_20, 0.90), 2)

# Pick 12 representative paths for visual display
step = max(1, n_paths // 12)
sample_paths = [paths[i] for i in range(0, n_paths, step)][:12]

eq = f"r_t = {alpha:+.5f} + ({phi:+.3f})*r_(t-1) + eps_t  |  EWMA vol={ewma_ann_vol:.1f}%  |  P(up|up)={p_uu*100:.1f}%"

print(json.dumps({
    "forecast_dates": f_dates,
    "bull": bull,
    "base": base,
    "bear": bear,
    "p10": p10,
    "p25": p25,
    "p50": p50,
    "p75": p75,
    "p90": p90,
    "sample_paths": sample_paths,
    "annualized_vol_pct": round(ann_vol, 2),
    "ewma_vol_pct": round(ewma_ann_vol, 2),
    "annualized_drift_pct": round((blended_ann_drift + vol_drag) * 100.0, 2),
    "var_95_pct": var_95,
    "support_level": support,
    "resistance_level": resistance,
    "prob_above_current_pct": prob_above,
    "prob_hit_target_pct": prob_target,
    "training_samples": len(rets),
    "ar1_phi": round(phi, 4),
    "ar1_alpha": round(alpha, 6),
    "up_regime_persistence_pct": round(p_uu * 100.0, 1),
    "dn_regime_persistence_pct": round(p_dd * 100.0, 1),
    "backtest_mape_pct": round(bt_mape, 2),
    "backtest_directional_acc_pct": round(bt_dir_acc, 1),
    "backtest_dates": bt_dates,
    "backtest_predicted": bt_preds,
    "equation_summary": eq,
    "feature_contributions": [
        {"name": "Historical AR(1) Momentum", "impact_pct": round(0.45 * hist_ann_drift * 100.0, 2), "detail": f"phi={phi:+.3f}, {len(rets)} sessions"},
        {"name": "Valuation Target Pull", "impact_pct": round(val_ann_pull * 100.0, 2), "detail": f"DCF/Peer target LKR {target_price:.2f}"},
        {"name": "News Sentiment Drift", "impact_pct": round(sent_ann_adj * 100.0, 2), "detail": f"Tone score {sentiment:+.2f}"},
        {"name": "EWMA Volatility Drag", "impact_pct": round(vol_drag * 100.0, 2), "detail": f"Lambda=0.94, vol {ewma_ann_vol:.1f}%"},
    ],
    "training_steps": [
        {"step": "1. Load Historical Graph", "detail": f"{len(prices)} daily closes ({dates[0]} → {dates[-1]})"},
        {"step": "2. Extract Log-Returns", "detail": f"{len(rets)} stationary return points; 80/20 split ({split_idx}/{len(rets)-split_idx})"},
        {"step": "3. Fit AR(1) + EWMA + Markov", "detail": f"phi={phi:+.3f}, EWMA={ewma_ann_vol:.1f}%, P(up|up)={p_uu*100:.1f}%"},
        {"step": "4. Holdout Walk-Forward Test", "detail": f"MAPE={bt_mape:.2f}%, Dir. Acc.={bt_dir_acc:.1f}%"},
        {"step": "5. 500-Path Residual Bootstrap", "detail": f"90D P50=LKR {p50[-1]:.2f}, VaR95=-{var_95:.2f}%"},
    ],
}))
'''


async def run_trajectory_simulator(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status(
        "trajectory_simulator",
        "sandbox",
        "Training AR(1)+EWMA+Markov model on historical graph & running 500-path bootstrap...",
    )

    assert ctx.dataset is not None and ctx.valuation is not None
    history = ctx.dataset.price_history
    p = ctx.dataset.profile
    # Deterministic seed per ticker so tests & demos are reproducible
    seed = sum(ord(ch) for ch in p.ticker) * 13 + 42

    payload = {
        "dates": [pt.date for pt in history],
        "prices": [pt.close for pt in history],
        "current_price": p.share_price_lkr,
        "target_price": ctx.valuation.blended_target_lkr,
        "sentiment": ctx.sentiment_score,
        "horizon_days": 90,
        "n_paths": 500,
        "seed": seed,
    }
    res = await ctx.sandbox.execute(TRAJECTORY_SCRIPT, payload)
    if not res.success:
        await ctx.set_status("trajectory_simulator", "failed", f"Sandbox error: {res.stderr}")
        raise RuntimeError(f"Trajectory Simulator sandbox failed: {res.stderr}")

    d = res.data
    source_label = (
        "Live CSE API (cse.lk)" if ctx.dataset.live_quote_enriched else "Hybrid CSE Trading Graph"
    )

    sim = TrajectorySimulation(
        paths_simulated=500,
        horizon_days=90,
        current_price_lkr=p.share_price_lkr,
        historical_dates=[pt.date for pt in history],
        historical_prices=[pt.close for pt in history],
        forecast_dates=d["forecast_dates"],
        bull=d["bull"],
        base=d["base"],
        bear=d["bear"],
        p10=d["p10"],
        p25=d["p25"],
        p50=d["p50"],
        p75=d["p75"],
        p90=d["p90"],
        annualized_vol_pct=float(d["annualized_vol_pct"]),
        annualized_drift_pct=float(d["annualized_drift_pct"]),
        var_95_pct=float(d["var_95_pct"]),
        support_level=float(d["support_level"]),
        resistance_level=float(d["resistance_level"]),
        prob_above_current_pct=float(d["prob_above_current_pct"]),
        prob_hit_target_pct=float(d["prob_hit_target_pct"]),
        target_price_lkr=ctx.valuation.blended_target_lkr,
        training_samples=int(d["training_samples"]),
        ar1_phi=float(d["ar1_phi"]),
        ewma_vol_pct=float(d["ewma_vol_pct"]),
        up_regime_persistence_pct=float(d["up_regime_persistence_pct"]),
        backtest_mape_pct=float(d["backtest_mape_pct"]),
        backtest_directional_acc_pct=float(d["backtest_directional_acc_pct"]),
        backtest_dates=d["backtest_dates"],
        backtest_predicted=d["backtest_predicted"],
        data_source_label=source_label,
        equation_summary=str(d["equation_summary"]),
        sample_paths=d["sample_paths"],
        feature_contributions=d["feature_contributions"],
        training_steps=d["training_steps"],
    )
    ctx.trajectory = sim

    metrics = [
        ComputedMetric(metric_id="METRIC_VAR_95", name="90D Value-at-Risk (95%)", value=sim.var_95_pct, unit="%", formula="5th percentile simulated 90D return", python_expr="abs(pct(term_ret, 0.05))", source_fact_ids=["FACT_PRICE"]),
        ComputedMetric(metric_id="METRIC_BACKTEST_MAPE", name="Holdout Backtest MAPE", value=sim.backtest_mape_pct, unit="%", formula="Mean abs % error on 20% holdout", python_expr="mean(|pred-actual|/actual)*100", source_fact_ids=["FACT_PRICE"]),
        ComputedMetric(metric_id="METRIC_EWMA_VOL", name="EWMA Annualized Volatility", value=sim.ewma_vol_pct, unit="%", formula="RiskMetrics EWMA lambda=0.94", python_expr="sqrt(ewma_var*252)*100", source_fact_ids=["FACT_PRICE"]),
        ComputedMetric(metric_id="METRIC_PROB_UP", name="90D Upside Probability", value=sim.prob_above_current_pct, unit="%", formula="Paths ending above spot / 500", python_expr="count(P_T>P_0)/500*100", source_fact_ids=["FACT_PRICE"]),
    ]
    ctx.add_metrics(metrics)
    ctx.tracker.record_sandbox_savings(2200)

    await ctx.add_sandbox_artifact(
        SandboxArtifact(
            agent_id="trajectory_simulator",
            title="Trained AR(1)+EWMA+Markov 500-Path Simulator",
            backend=res.backend,
            ast_verified=res.ast_verified,
            success=res.success,
            duration_ms=res.duration_ms,
            code=TRAJECTORY_SCRIPT,
            stdout=f"equation: {sim.equation_summary}\nbacktest_mape: {sim.backtest_mape_pct}%\ndir_acc: {sim.backtest_directional_acc_pct}%\nvar_95: -{sim.var_95_pct}%\nbase_90d: LKR {sim.base[-1]:.2f}",
            stderr=res.stderr,
            metrics_produced=[m.metric_id for m in metrics],
        )
    )

    await ctx.emit_cb(
        PipelineEvent(
            event_type="trajectory_ready",
            run_id=ctx.run_id,
            timestamp=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            agent_id="trajectory_simulator",
            summary=f"Trained on {sim.training_samples} returns · MAPE {sim.backtest_mape_pct:.2f}% · 90D Base LKR {sim.base[-1]:.2f}",
            payload=sim.model_dump(),
        )
    )

    summary = (
        f"Trained on {sim.training_samples} sessions ({source_label}). "
        f"MAPE {sim.backtest_mape_pct:.2f}%, EWMA Vol {sim.ewma_vol_pct:.1f}%, "
        f"90D P50 LKR {sim.base[-1]:.2f}, VaR95 -{sim.var_95_pct:.2f}%."
    )
    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("trajectory_simulator", "verified", summary, latency_ms=latency_ms)

    await ctx.send_message("trajectory_simulator", "risk_advocate", "analysis", f"Shared VaR95 (-{sim.var_95_pct:.2f}%) & EWMA vol ({sim.ewma_vol_pct:.1f}%)", f"Support LKR {sim.support_level} / Resistance LKR {sim.resistance_level}", 0)
    await ctx.send_message("trajectory_simulator", "memo_synthesizer", "analysis", f"Published 90D trained fan chart (P50 LKR {sim.base[-1]:.2f}, {sim.prob_above_current_pct:.1f}% upside prob)", sim.equation_summary, 0)
    await ctx.emit_tokens()
