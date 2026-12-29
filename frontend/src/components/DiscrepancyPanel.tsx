"use client";

import type { DiscrepancyFlag } from "@/lib/types";
import { AlertTriangle, CheckCircle2, FileSearch, XCircle } from "lucide-react";

interface DiscrepancyPanelProps {
  discrepancies: DiscrepancyFlag[];
}

export function DiscrepancyPanel({ discrepancies }: DiscrepancyPanelProps) {
  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-4 shadow-xl">
      <div className="mb-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
          <FileSearch className="h-4 w-4 text-amber-400" />
          Management Commentary vs. Verified Numbers
        </h2>
        <p className="text-[11px] text-slate-400">
          Cross-checked by Commentary Auditor against sandbox-computed MetricLedger entries.
        </p>
      </div>

      {discrepancies.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-6 text-center text-xs text-slate-500">
          Run the desk to audit executive quotes against quarterly numbers.
        </div>
      ) : (
        <div className="space-y-2.5">
          {discrepancies.map((d) => {
            const isAligned = d.verdict === "aligned";
            const isSpin = d.verdict === "spin";
            const badgeClass = isAligned
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : isSpin
                ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300";
            const Icon = isAligned ? CheckCircle2 : isSpin ? AlertTriangle : XCircle;

            return (
              <div
                key={d.id}
                className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px]">
                    <span className="font-semibold text-slate-100">{d.speaker}</span>
                    <span className="text-slate-500">
                      {" "}
                      · {d.role} · {d.source_doc}
                    </span>
                  </div>
                  <span
                    className={`flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${badgeClass}`}
                  >
                    <Icon className="h-3 w-3" />
                    {d.verdict}
                  </span>
                </div>

                <blockquote className="border-l-2 border-slate-700 pl-3 text-xs italic text-slate-300">
                  &ldquo;{d.quote}&rdquo;
                </blockquote>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-2 text-[11px]">
                  <span className="text-slate-300">{d.explanation}</span>
                  <span className="shrink-0 font-mono text-[10.5px] font-semibold text-cyan-300">
                    {d.actual_metric_id}: {d.actual_value} {d.actual_unit}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
