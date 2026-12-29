"use client";

import { shortDate, signed } from "@/lib/format";
import type { TrajectorySimulation } from "@/lib/types";
import { useEffect, useMemo, useRef, useState } from "react";

const H = 340;
const L = 48;
const R = 118;
const T = 22;
const B = 28;

function niceTicks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

/** Push labels apart so none overlap, keeping their order. */
function spread<TItem extends { y: number }>(items: TItem[], gap: number): TItem[] {
  const sorted = [...items].sort((a, b) => a.y - b.y).map((i) => ({ ...i }));
  for (let i = 1; i < sorted.length; i++) sorted[i].y = Math.max(sorted[i].y, sorted[i - 1].y + gap);
  return sorted;
}

export function TrajectoryChart({ trajectory: t }: { trajectory: TrajectorySimulation }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [paths, setPaths] = useState(false);
  const [test, setTest] = useState(true);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    const split = t.historical_prices.length - 1;
    const n = split + t.forecast_dates.length;
    const all = [...t.historical_prices, ...t.p10, ...t.p90, ...t.backtest_predicted, t.target_price_lkr];
    const lo = Math.min(...all) * 0.985;
    const hi = Math.max(...all) * 1.015;
    const x = (i: number) => L + (i / Math.max(1, n - 1)) * (width - L - R);
    const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const line = (vals: number[], from: number) =>
      vals.map((v, i) => `${i ? "L" : "M"}${x(from + i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    const band = (up: number[], down: number[]) =>
      `${line(up, split)}${down
        .map((v, i) => `L${x(split + i).toFixed(1)} ${y(v).toFixed(1)}`)
        .reverse()
        .join("")}Z`;
    return { split, n, x, y, line, band, ticks: niceTicks(lo, hi) };
  }, [t, width]);

  const last = t.forecast_dates.length - 1;
  const ends = spread(
    [
      { name: "Bull", v: t.bull[last], y: g.y(t.bull[last]) },
      { name: "Median", v: t.p50[last], y: g.y(t.p50[last]) },
      { name: "Bear", v: t.bear[last], y: g.y(t.bear[last]) },
    ],
    17,
  );

  const hoverF = at !== null && at >= g.split ? at - g.split : null;
  const hoverDate = at === null ? "" : hoverF !== null ? t.forecast_dates[hoverF] : t.historical_dates[at];
  const backtestFrom = g.split - t.backtest_predicted.length + 1;
  const maxImpact = Math.max(0.01, ...t.feature_contributions.map((f) => Math.abs(f.impact_pct)));

  const lastClose = t.historical_prices[g.split];
  const priceGap = Math.abs(t.current_price_lkr / lastClose - 1) > 0.05;

  const facts: Array<[string, string]> = [
    ["Average miss on held-back days", `${t.backtest_mape_pct.toFixed(2)}%`],
    ["Direction called right", `${t.backtest_directional_acc_pct.toFixed(0)}%`],
    ["Paths ending above today", `${t.prob_above_current_pct.toFixed(0)}%`],
    ["Paths reaching the target", `${t.prob_hit_target_pct.toFixed(0)}%`],
    ["Yearly volatility", `${t.annualized_vol_pct.toFixed(1)}%`],
    ["95% value at risk", `${Math.abs(t.var_95_pct).toFixed(2)}%`],
    ["Support", t.support_level.toFixed(2)],
    ["Resistance", t.resistance_level.toFixed(2)],
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <h3 className="mr-auto text-base font-bold">Price and 90-day forecast, LKR</h3>
        <label className="flex cursor-pointer items-center gap-2 py-1">
          <input type="checkbox" checked={test} onChange={(e) => setTest(e.target.checked)} className="size-4 accent-ink" />
          <svg width="22" height="4" aria-hidden><line x2="22" y1="2" y2="2" strokeWidth="2" strokeDasharray="4 3" className="stroke-fault" /></svg>
          Model&apos;s guess on held-back days
        </label>
        <label className="flex cursor-pointer items-center gap-2 py-1">
          <input type="checkbox" checked={paths} onChange={(e) => setPaths(e.target.checked)} className="size-4 accent-ink" />
          {t.sample_paths.length} of {t.paths_simulated} simulated paths
        </label>
      </div>

      <div ref={box} className="relative mt-3">
        <svg
          width={width}
          height={H}
          className="block"
          role="img"
          aria-label={`Price history to ${t.current_price_lkr.toFixed(2)} rupees, then a forecast range ending between ${t.p10[last]} and ${t.p90[last]}`}
          onPointerMove={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
            const i = Math.round(((px - L) / (width - L - R)) * (g.n - 1));
            setAt(i >= 0 && i < g.n ? i : null);
          }}
          onPointerLeave={() => setAt(null)}
        >
          {g.ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={width - R} y1={g.y(v)} y2={g.y(v)} className="stroke-rule/60" />
              <text x={L - 8} y={g.y(v) + 4} textAnchor="end" className="fill-mute text-xs">
                {v.toFixed(1)}
              </text>
            </g>
          ))}

          <path d={g.band(t.p90, t.p10)} className="fill-forecast/12" />
          <path d={g.band(t.p75, t.p25)} className="fill-forecast/18" />
          {paths &&
            t.sample_paths.map((p, i) => (
              <path key={i} d={g.line(p, g.split)} fill="none" strokeWidth={1} className="stroke-forecast/35" />
            ))}
          <path d={g.line(t.p50, g.split)} fill="none" strokeWidth={2} className="stroke-forecast" />
          <path d={g.line(t.historical_prices, 0)} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-ink" />
          {test && (
            <path d={g.line(t.backtest_predicted, backtestFrom)} fill="none" strokeWidth={2} strokeDasharray="4 3" className="stroke-fault" />
          )}

          <line x1={L} x2={width - R} y1={g.y(t.target_price_lkr)} y2={g.y(t.target_price_lkr)} strokeDasharray="2 4" className="stroke-ink" />
          <text x={L + 4} y={g.y(t.target_price_lkr) - 6} className="fill-ink text-xs font-semibold">
            12-month target {t.target_price_lkr.toFixed(2)}
          </text>
          <line x1={g.x(g.split)} x2={g.x(g.split)} y1={T} y2={H - B} className="stroke-ink" />
          <text x={g.x(g.split)} y={T - 8} textAnchor="middle" className="fill-ink text-xs font-semibold">
            Today {t.current_price_lkr.toFixed(2)}
          </text>

          {ends.map((e) => (
            <text key={e.name} x={width - R + 10} y={e.y + 4} className="fill-ink text-[13px]">
              {e.name} <tspan className="font-bold">{e.v.toFixed(2)}</tspan>
            </text>
          ))}

          {[
            { i: 0, d: t.historical_dates[0], a: "start" as const },
            { i: g.split, d: t.historical_dates[g.split], a: "middle" as const },
            { i: g.n - 1, d: t.forecast_dates[last], a: "end" as const },
          ].map((l) => (
            <text key={l.i} x={g.x(l.i)} y={H - 8} textAnchor={l.a} className="fill-mute text-xs">
              {shortDate(l.d)}
            </text>
          ))}

          {at !== null && <line x1={g.x(at)} x2={g.x(at)} y1={T} y2={H - B} className="stroke-mute" strokeDasharray="2 2" />}
        </svg>

        {at !== null && (
          <div
            className="pointer-events-none absolute top-8 rounded-[3px] bg-ink px-3 py-2 text-[13px] text-panel"
            style={g.x(at) > width / 2 ? { right: width - g.x(at) + 10 } : { left: g.x(at) + 10 }}
          >
            <span className="block">{shortDate(hoverDate)}</span>
            {hoverF !== null ? (
              <>
                <strong className="block">Median {t.p50[hoverF].toFixed(2)}</strong>
                8 in 10 paths: {t.p10[hoverF].toFixed(2)} to {t.p90[hoverF].toFixed(2)}
              </>
            ) : (
              <>
                <strong className="block">Close {t.historical_prices[at].toFixed(2)}</strong>
                {test && at >= backtestFrom && `Guess ${t.backtest_predicted[at - backtestFrom].toFixed(2)}`}
              </>
            )}
          </div>
        )}
      </div>
      <p className="text-[13px] text-mute">
        Dark band: the middle half of paths. Light band: 8 in 10 paths. Trained on {t.training_samples} daily moves.
      </p>

      {priceGap && (
        <p className="mt-3 max-w-[75ch] border-l-4 border-fault pl-3 font-medium">
          The history here ends at {lastClose.toFixed(2)}, but today&apos;s price is {t.current_price_lkr.toFixed(2)}.
          The model learned from prices that may be out of date, so treat this forecast with care.
        </p>
      )}

      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-3">
        <dl>
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-t border-rule py-1.5">
              <dt>{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>

        <div>
          <h4 className="font-bold">
            What moves the forecast: {signed(t.annualized_drift_pct)}% a year
          </h4>
          <ul className="mt-2 space-y-3">
            {t.feature_contributions.map((f) => {
              const w = (Math.abs(f.impact_pct) / maxImpact) * 50;
              return (
                <li key={f.name}>
                  <span className="flex justify-between gap-3">
                    <span title={f.detail}>{f.name}</span>
                    <span className="font-semibold">{signed(f.impact_pct, 2)}%</span>
                  </span>
                  <span className="relative mt-1 block h-2 bg-well">
                    <span
                      className={`absolute inset-y-0 ${f.impact_pct >= 0 ? "bg-forecast" : "bg-fault"}`}
                      style={f.impact_pct >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
                    />
                    <span className="absolute inset-y-0 left-1/2 w-px bg-ink" />
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h4 className="font-bold">How it was built</h4>
          <ol className="mt-2 space-y-2">
            {t.training_steps.map((s) => (
              <li key={s.step}>
                <span className="font-medium">{s.step}</span>
                <span className="block text-[13px] text-mute wrap-anywhere">{s.detail}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <details className="mt-6">
        <summary className="py-2 font-medium">Forecast as a table</summary>
        <div className="overflow-x-auto">
          <table className="w-full max-w-3xl text-right">
            <thead className="text-mute">
              <tr>
                {["Date", "Low (P10)", "P25", "Median", "P75", "High (P90)"].map((h) => (
                  <th key={h} className="py-1.5 pl-4 font-medium first:pl-0 first:text-left">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.forecast_dates.map((d, i) =>
                i % 10 === 0 || i === last ? (
                  <tr key={d} className="border-t border-rule">
                    <td className="py-1 text-left">{shortDate(d)}</td>
                    {[t.p10, t.p25, t.p50, t.p75, t.p90].map((s, j) => (
                      <td key={j} className="pl-4">{s[i].toFixed(2)}</td>
                    ))}
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
