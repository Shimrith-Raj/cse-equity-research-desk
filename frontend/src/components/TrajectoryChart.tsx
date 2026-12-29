"use client";

import type { TrajectorySimulation } from "@/lib/types";
import { Activity, CheckCircle2, Layers, Sparkles, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";

interface TrajectoryChartProps {
  trajectory: TrajectorySimulation | null;
  ticker: string;
}

export function TrajectoryChart({ trajectory, ticker }: TrajectoryChartProps) {
  const [showSamplePaths, setShowSamplePaths] = useState(true);
  const [showBacktest, setShowBacktest] = useState(true);

  const chart = useMemo(() => {
    if (!trajectory) return null;
    const histPrices = trajectory.historical_prices;
    const fDates = trajectory.forecast_dates;
    const hLen = histPrices.length;
    const fLen = fDates.length;
    const totalPoints = hLen + fLen - 1;

    const allVals: number[] = [
      ...histPrices,
      ...trajectory.p10,
      ...trajectory.p90,
      trajectory.target_price_lkr,
      trajectory.support_level,
      trajectory.resistance_level,
      ...trajectory.backtest_predicted,
    ];
    const minVal = Math.min(...allVals) * 0.96;
    const maxVal = Math.max(...allVals) * 1.04;
    const span = Math.max(0.01, maxVal - minVal);

    const W = 860;
    const H = 310;
    const PAD_L = 56;
    const PAD_R = 18;
    const PAD_T = 20;
    const PAD_B = 28;
    const plotW = W - PAD_L - PAD_R;
    const plotH = H - PAD_T - PAD_B;

    const xAt = (idx: number) => PAD_L + (idx / Math.max(1, totalPoints - 1)) * plotW;
    const yAt = (val: number) => PAD_T + (1 - (val - minVal) / span) * plotH;

    const linePath = (vals: number[], offsetIdx = 0) =>
      vals.map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(offsetIdx + i).toFixed(1)} ${yAt(v).toFixed(1)}`).join(" ");

    const areaPath = (upper: number[], lower: number[], offsetIdx: number) => {
      const top = upper.map((v, i) => `${i === 0 ? "M" : "L"} ${xAt(offsetIdx + i).toFixed(1)} ${yAt(v).toFixed(1)}`);
      const bot = lower
        .map((v, i) => ({ x: xAt(offsetIdx + i), y: yAt(v) }))
        .reverse()
        .map((pt) => `L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      return `${top.join(" ")} ${bot.join(" ")} Z`;
    };

    const splitIdx = hLen - 1;
    const btStartIdx = Math.max(0, hLen - trajectory.backtest_predicted.length);

    const yTicks = Array.from({ length: 5 }, (_, i) => minVal + (span * i) / 4);

    return {
      W,
      H,
      PAD_L,
      PAD_R,
      PAD_T,
      PAD_B,
      plotW,
      splitX: xAt(splitIdx),
      yTicks,
      yAt,
      histPath: linePath(histPrices, 0),
      btPath: linePath(trajectory.backtest_predicted, btStartIdx),
      coneOuter: areaPath(trajectory.p90, trajectory.p10, splitIdx),
      coneInner: areaPath(trajectory.p75, trajectory.p25, splitIdx),
      bullPath: linePath(trajectory.bull, splitIdx),
      basePath: linePath(trajectory.base, splitIdx),
      bearPath: linePath(trajectory.bear, splitIdx),
      samplePaths: trajectory.sample_paths.map((sp) => linePath(sp, splitIdx)),
      histEndDate: trajectory.historical_dates[hLen - 1] || "",
      histStartDate: trajectory.historical_dates[0] || "",
      forecastEndDate: fDates[fLen - 1] || "",
    };
  }, [trajectory]);

  if (!trajectory || !chart) {
    return (
      <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
          <TrendingUp className="h-4 w-4 text-cyan-400" />
          Historical-Graph-Trained Trajectory Simulator
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Run the 10-agent desk to train AR(1) + EWMA + Markov regime parameters on {ticker}&apos;s trading graph and project 500 Monte Carlo paths.
        </p>
      </section>
    );
  }

  const maxAbsImpact = Math.max(
    1,
    ...trajectory.feature_contributions.map((f) => Math.abs(f.impact_pct))
  );

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-4 shadow-xl">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <TrendingUp className="h-4 w-4 text-cyan-400" />
              Price Trajectory Forecast — {ticker}
            </h2>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              {trajectory.data_source_label}
            </span>
            <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 font-mono text-[10px] text-violet-300">
              Trained on {trajectory.training_samples} sessions
            </span>
          </div>
          <p className="mt-1 font-mono text-[10.5px] text-slate-400">
            {trajectory.equation_summary}
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10.5px]">
          <button
            type="button"
            onClick={() => setShowSamplePaths((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 transition ${
              showSamplePaths
                ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            <Layers className="mr-1 inline h-3 w-3" />
            Sample Paths (12/500)
          </button>
          <button
            type="button"
            onClick={() => setShowBacktest((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 transition ${
              showBacktest
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            <Activity className="mr-1 inline h-3 w-3" />
            Backtest Fit
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "90D BULL (P85)", val: `LKR ${trajectory.bull[trajectory.bull.length - 1].toFixed(2)}`, color: "text-emerald-400" },
          { label: "90D BASE (P50)", val: `LKR ${trajectory.base[trajectory.base.length - 1].toFixed(2)}`, color: "text-cyan-300" },
          { label: "90D BEAR (P15)", val: `LKR ${trajectory.bear[trajectory.bear.length - 1].toFixed(2)}`, color: "text-rose-400" },
          { label: "BACKTEST MAPE", val: `${trajectory.backtest_mape_pct.toFixed(2)}%`, color: "text-amber-300" },
          { label: "DIR. ACCURACY", val: `${trajectory.backtest_directional_acc_pct.toFixed(1)}%`, color: "text-emerald-300" },
          { label: "95% VaR (90D)", val: `-${trajectory.var_95_pct.toFixed(2)}%`, color: "text-rose-300" },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2 font-mono"
          >
            <div className="text-[9.5px] text-slate-500">{k.label}</div>
            <div className={`mt-0.5 tabular-nums text-xs font-bold ${k.color}`}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* Interactive SVG Fan Chart */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#070B14] p-2">
        <svg viewBox={`0 0 ${chart.W} ${chart.H}`} className="h-[290px] w-full sm:h-[320px]">
          <defs>
            <linearGradient id="coneOuterGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.04" />
            </linearGradient>
            <linearGradient id="coneInnerGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines & Y ticks */}
          {chart.yTicks.map((tv) => (
            <g key={tv}>
              <line
                x1={chart.PAD_L}
                y1={chart.yAt(tv)}
                x2={chart.W - chart.PAD_R}
                y2={chart.yAt(tv)}
                stroke="#1e293b"
                strokeWidth="0.7"
              />
              <text
                x={chart.PAD_L - 8}
                y={chart.yAt(tv) + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="9.5"
                fontFamily="var(--font-mono), monospace"
              >
                {tv.toFixed(1)}
              </text>
            </g>
          ))}

          {/* Target Price & Support/Resistance */}
          <line
            x1={chart.splitX}
            y1={chart.yAt(trajectory.target_price_lkr)}
            x2={chart.W - chart.PAD_R}
            y2={chart.yAt(trajectory.target_price_lkr)}
            stroke="#34d399"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          <text
            x={chart.W - chart.PAD_R - 4}
            y={chart.yAt(trajectory.target_price_lkr) - 5}
            textAnchor="end"
            fill="#34d399"
            fontSize="9"
            fontFamily="var(--font-mono), monospace"
          >
            12M Target {trajectory.target_price_lkr.toFixed(2)}
          </text>

          {/* Today divider */}
          <line
            x1={chart.splitX}
            y1={chart.PAD_T}
            x2={chart.splitX}
            y2={chart.H - chart.PAD_B}
            stroke="#475569"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <text
            x={chart.splitX}
            y={chart.PAD_T - 6}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="9"
            fontFamily="var(--font-mono), monospace"
          >
            NOW ({trajectory.current_price_lkr.toFixed(2)})
          </text>

          {/* Fan Cones */}
          <path d={chart.coneOuter} fill="url(#coneOuterGrad)" />
          <path d={chart.coneInner} fill="url(#coneInnerGrad)" />

          {/* Sample Paths (12/500) */}
          {showSamplePaths &&
            chart.samplePaths.map((sp, idx) => (
              <path
                key={idx}
                d={sp}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="0.9"
                opacity="0.24"
              />
            ))}

          {/* Forecast Curves */}
          <path d={chart.bullPath} fill="none" stroke="#10b981" strokeWidth="1.8" strokeDasharray="5 3" />
          <path d={chart.bearPath} fill="none" stroke="#f43f5e" strokeWidth="1.8" strokeDasharray="5 3" />
          <path d={chart.basePath} fill="none" stroke="#22d3ee" strokeWidth="2.4" />

          {/* Realized Historical Trading Graph */}
          <path d={chart.histPath} fill="none" stroke="#f8fafc" strokeWidth="2.2" />

          {/* Holdout Backtest Overlay */}
          {showBacktest && chart.btPath && (
            <path d={chart.btPath} fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="3 2" />
          )}

          {/* X-axis labels */}
          <text x={chart.PAD_L} y={chart.H - 8} fill="#64748b" fontSize="9.5" fontFamily="var(--font-mono), monospace">
            {chart.histStartDate}
          </text>
          <text x={chart.splitX} y={chart.H - 8} textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="var(--font-mono), monospace">
            {chart.histEndDate}
          </text>
          <text x={chart.W - chart.PAD_R} y={chart.H - 8} textAnchor="end" fill="#64748b" fontSize="9.5" fontFamily="var(--font-mono), monospace">
            {chart.forecastEndDate} (+90D)
          </text>
        </svg>
      </div>

      {/* How the Model Predicts Panel */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* 5-step pipeline breakdown */}
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-slate-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            How the Model Predicts (Live Pipeline)
          </div>
          <div className="space-y-2">
            {trajectory.training_steps.map((s) => (
              <div key={s.step} className="flex items-start gap-2 text-[11px]">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <div>
                  <span className="font-semibold text-slate-200">{s.step}:</span>{" "}
                  <span className="font-mono text-[10.5px] text-slate-400">{s.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Signal attribution bars */}
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-xs font-bold text-slate-200">
            <span>Annualized Drift Attribution</span>
            <span className="font-mono text-[10px] text-cyan-300">
              Blended: {trajectory.annualized_drift_pct >= 0 ? "+" : ""}
              {trajectory.annualized_drift_pct.toFixed(2)}% / yr
            </span>
          </div>
          <div className="space-y-2.5">
            {trajectory.feature_contributions.map((fc) => {
              const pct = Math.min(100, (Math.abs(fc.impact_pct) / maxAbsImpact) * 100);
              const pos = fc.impact_pct >= 0;
              return (
                <div key={fc.name}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">
                      {fc.name}{" "}
                      <span className="font-mono text-[9.5px] text-slate-500">({fc.detail})</span>
                    </span>
                    <span
                      className={`tabular-nums font-mono font-semibold ${
                        pos ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {pos ? "+" : ""}
                      {fc.impact_pct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${pos ? "bg-emerald-500/80" : "bg-rose-500/80"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
