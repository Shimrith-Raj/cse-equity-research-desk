"use client";

import { markdownExportUrl } from "@/lib/api";
import type { ComputedMetric, FactEntry, RunResult } from "@/lib/types";
import { CheckCircle2, Download, FileJson, ShieldCheck } from "lucide-react";
import { useMemo } from "react";

interface ResearchMemoViewProps {
  run: RunResult | null;
}

function renderWithCitations(
  text: string,
  lookup: Map<string, { label: string; value: number; unit: string; detail: string }>
) {
  const parts = text.split(/(\[(?:FACT|METRIC)_[A-Z0-9_]+\])/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\[(FACT_[A-Z0-9_]+|METRIC_[A-Z0-9_]+)\]$/);
    if (!match) return <span key={idx}>{part}</span>;
    const id = match[1];
    const info = lookup.get(id);
    const isMetric = id.startsWith("METRIC_");
    return (
      <span
        key={idx}
        title={
          info
            ? `${info.label}: ${info.value} ${info.unit}\n${info.detail}`
            : `Citation ${id}`
        }
        className={`mx-0.5 inline-flex cursor-help items-center rounded border px-1 py-0 font-mono text-[10px] font-semibold transition ${
          isMetric
            ? "border-cyan-500/35 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
            : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
        }`}
      >
        {id}
      </span>
    );
  });
}

export function ResearchMemoView({ run }: ResearchMemoViewProps) {
  const lookup = useMemo(() => {
    const map = new Map<string, { label: string; value: number; unit: string; detail: string }>();
    if (!run) return map;
    for (const f of run.facts as FactEntry[]) {
      map.set(f.fact_id, {
        label: f.label,
        value: f.value,
        unit: f.unit,
        detail: `Source: ${f.source} (${f.period})`,
      });
    }
    for (const m of run.metrics as ComputedMetric[]) {
      map.set(m.metric_id, {
        label: m.name,
        value: m.value,
        unit: m.unit,
        detail: `Formula: ${m.formula} (AST Sandbox)`,
      });
    }
    return map;
  }, [run]);

  if (!run) {
    return (
      <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-6 text-center text-xs text-slate-500">
        Your cited Equity Research Memo &amp; Zero-Hallucination Math Scorecard will appear here after running the desk.
      </section>
    );
  }

  const { memo, verification_report: vr, verification_history: hist } = run;
  const ratingColor =
    memo.rating === "BUY"
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : memo.rating === "SELL"
        ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
        : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  function downloadJson() {
    if (!run) return;
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${run.ticker.replace(".", "_")}_run.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-5 shadow-xl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-bold ${ratingColor}`}>
              {memo.rating}
            </span>
            <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {memo.conviction} CONVICTION
            </span>
            <span className="font-mono text-xs text-slate-400">
              Spot LKR {memo.current_price_lkr.toFixed(2)} → Target{" "}
              <span className="font-bold text-slate-100">LKR {memo.target_price_lkr.toFixed(2)}</span>{" "}
              <span className={memo.upside_pct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                ({memo.upside_pct >= 0 ? "+" : ""}
                {memo.upside_pct.toFixed(2)}%)
              </span>
            </span>
          </div>
          <h2 className="mt-2 text-lg font-bold text-slate-100">{memo.headline}</h2>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={markdownExportUrl(run.run_id)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <Download className="h-3.5 w-3.5" />
            Export MD
          </a>
          <button
            type="button"
            onClick={downloadJson}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-300 transition hover:text-white"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Zero-Hallucination Math Scorecard */}
      <div className="my-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Zero-Hallucination Math Verification Scorecard
          </div>
          <div className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
            {vr.verified_count}/{vr.total_claims} VERIFIED ({vr.pass_rate_pct.toFixed(1)}%) ·{" "}
            {hist.length} ATTEMPT(S)
          </div>
        </div>
        {hist.length > 1 && (
          <div className="mt-2 space-y-1 border-t border-emerald-500/20 pt-2 font-mono text-[10.5px]">
            {hist.map((h) => (
              <div
                key={h.attempt}
                className={h.passed ? "text-emerald-300" : "text-amber-300"}
              >
                Attempt #{h.attempt}:{" "}
                {h.passed
                  ? `PASS (${h.verified_count}/${h.total_claims} verified — self-healed!)`
                  : `CAUGHT ${h.mismatch_count} mismatch(es): ${h.errors[0] || ""}`}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Executive Thesis */}
      <div className="mb-5 rounded-xl border border-slate-800 bg-[#070B14] p-4">
        <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
          Executive Thesis
        </div>
        <p className="text-sm leading-relaxed text-slate-200">
          {renderWithCitations(memo.thesis, lookup)}
        </p>
      </div>

      {/* Memo Sections */}
      <div className="grid gap-4 md:grid-cols-2">
        {memo.sections.map((s) => (
          <div
            key={s.id}
            className="rounded-xl border border-slate-800 bg-[#070B14] p-4"
          >
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              {s.title}
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              {renderWithCitations(s.content, lookup)}
            </p>
          </div>
        ))}
      </div>

      <p className="mt-4 text-[10.5px] text-slate-500">
        Hover over any <span className="font-mono text-emerald-400">[FACT_*]</span> or{" "}
        <span className="font-mono text-cyan-400">[METRIC_*]</span> pill to inspect its exact source, formula, and verified value. Not financial advice.
      </p>
    </section>
  );
}
