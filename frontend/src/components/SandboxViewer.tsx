"use client";

import type { ComputedMetric, SandboxArtifact } from "@/lib/types";
import { CheckCircle2, Code2, ShieldCheck, Terminal } from "lucide-react";
import { useState } from "react";

interface SandboxViewerProps {
  artifacts: SandboxArtifact[];
  metrics: ComputedMetric[];
}

export function SandboxViewer({ artifacts, metrics }: SandboxViewerProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = artifacts[activeIdx] || artifacts[0] || null;

  const keyMetricIds = [
    "METRIC_ROE",
    "METRIC_PE",
    "METRIC_PB",
    "METRIC_DE",
    "METRIC_NET_MARGIN",
    "METRIC_REV_YOY",
  ];
  const heroMetrics = metrics.filter((m) => keyMetricIds.includes(m.metric_id));

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <Code2 className="h-4 w-4 text-violet-400" />
            AST-Guarded Python Code Sandbox
          </h2>
          <p className="text-[11px] text-slate-400">
            Every ratio, DCF value, and forecast path is executed in an isolated subprocess (0 LLM tokens).
          </p>
        </div>
        {current && (
          <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            AST Guard Verified · {current.backend} · {current.duration_ms.toFixed(0)} ms
          </span>
        )}
      </div>

      {/* Verified Ratio KPI Cards */}
      {heroMetrics.length > 0 && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {heroMetrics.map((m) => (
            <div
              key={m.metric_id}
              className="rounded-lg border border-slate-800 bg-[#070B14] px-3 py-2"
              title={`Formula: ${m.formula}`}
            >
              <div className="font-mono text-[9.5px] uppercase text-slate-500">{m.metric_id.replace("METRIC_", "")}</div>
              <div className="mt-0.5 tabular-nums font-mono text-sm font-bold text-slate-100">
                {m.value.toFixed(2)}
                <span className="ml-0.5 text-[10px] font-normal text-cyan-400">{m.unit}</span>
              </div>
              <div className="truncate text-[9.5px] text-slate-500">{m.formula}</div>
            </div>
          ))}
        </div>
      )}

      {artifacts.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#070B14] p-6 text-center text-xs text-slate-500">
          No sandbox scripts executed yet. Click &ldquo;Run 10-Agent Desk&rdquo; to inspect live Python execution.
        </div>
      ) : (
        <>
          {/* Script Tabs */}
          <div className="mb-2 flex flex-wrap gap-1.5">
            {artifacts.map((art, idx) => (
              <button
                key={art.agent_id + art.title}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition ${
                  idx === activeIdx
                    ? "border-violet-500/50 bg-violet-500/15 text-violet-200"
                    : "border-slate-800 bg-[#070B14] text-slate-400 hover:text-slate-200"
                }`}
              >
                <CheckCircle2 className="mr-1 inline h-3 w-3 text-emerald-400" />
                {art.agent_id.replace("_", " ")}
              </button>
            ))}
          </div>

          {current && (
            <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
              <div className="max-h-[280px] overflow-auto rounded-xl border border-slate-800 bg-[#05080F] p-3">
                <pre className="font-mono text-[10.5px] leading-relaxed text-slate-300">
                  <code>{current.code}</code>
                </pre>
              </div>
              <div className="flex flex-col rounded-xl border border-slate-800 bg-[#05080F] p-3">
                <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-emerald-400">
                  <Terminal className="h-3.5 w-3.5" />
                  Sandbox stdout
                </div>
                <pre className="max-h-[220px] flex-1 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-cyan-200">
                  {current.stdout || current.stderr || "(no output)"}
                </pre>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
