"use client";

import { FiguresView, QuotesView } from "@/components/Findings";
import { ResearchMemoView } from "@/components/ResearchMemoView";
import { SandboxViewer } from "@/components/SandboxViewer";
import { TrajectoryChart } from "@/components/TrajectoryChart";
import { markdownExportUrl } from "@/lib/api";
import { signed } from "@/lib/format";
import type { RunResult } from "@/lib/types";
import { useRef, useState } from "react";

const TABS = [
  { id: "memo", label: "Memo" },
  { id: "forecast", label: "Forecast" },
  { id: "quotes", label: "Management quotes" },
  { id: "figures", label: "Checked figures" },
  { id: "code", label: "Code" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function downloadJson(run: RunResult) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${run.ticker.replace(".", "_")}_run.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function Results({ run }: { run: RunResult }) {
  const [tab, setTab] = useState<TabId>("memo");
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const { memo, valuation, verification_report: check, verification_history: drafts } = run;
  const caught = drafts.reduce((n, d) => n + d.mismatch_count + d.uncited_count, 0);

  function onKey(e: React.KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + step + TABS.length) % TABS.length].id;
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const exportLink = "underline decoration-rule underline-offset-4 hover:decoration-ink";

  return (
    <section aria-label={`Research on ${run.company_name}`} className="rounded-[3px] bg-panel">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-4 px-4 pt-5 pb-5 lg:px-6">
        <div>
          <h2 className="text-mute">{run.company_name}</h2>
          <p className="wide text-5xl leading-none font-extrabold tracking-tight">{memo.rating}</p>
        </div>
        <p className="text-2xl leading-none font-semibold">
          {memo.current_price_lkr.toFixed(2)} <span className="text-mute">to</span> {memo.target_price_lkr.toFixed(2)}{" "}
          <span className={memo.upside_pct >= 0 ? "text-gain" : "text-fault"}>{signed(memo.upside_pct)}%</span>
          <span className="mt-1.5 block text-sm font-normal text-mute">
            LKR, 12-month target, {memo.conviction.toLowerCase()} conviction
          </span>
        </p>
        <dl className="flex gap-6">
          {(
            [
              ["Cash flow", valuation.dcf_fair_value_lkr],
              ["Peer earnings", valuation.peer_pe_value_lkr],
              ["Peer book value", valuation.peer_pb_value_lkr],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dd className="text-base leading-none font-semibold">{v.toFixed(2)}</dd>
              <dt className="mt-1.5 text-mute">{k}</dt>
            </div>
          ))}
        </dl>
        <p className={`lg:ml-auto ${check.passed ? "" : "font-bold text-fault"}`}>
          <span className="block text-base leading-none font-semibold">
            {check.verified_count} of {check.total_claims} figures check out
          </span>
          <span className="mt-1.5 block text-mute">
            {caught > 0
              ? `${caught} wrong ${caught === 1 ? "figure" : "figures"} caught over ${drafts.length} drafts`
              : "Right on the first draft"}
            {`, ${run.token_usage.total_tokens.toLocaleString("en-US")} tokens, $${run.token_usage.estimated_cost_usd.toFixed(4)}`}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 border-y border-rule px-2 lg:px-4">
        <div role="tablist" aria-label="Research" onKeyDown={onKey} className="flex overflow-x-auto">
          {TABS.map((t) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="tabpanel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`border-b-4 px-3 pt-3 pb-2 whitespace-nowrap -outline-offset-2 ${
                tab === t.id ? "border-ink font-bold" : "border-transparent text-mute hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-5 px-2 py-2">
          <a href={markdownExportUrl(run.run_id)} className={exportLink}>
            Download memo
          </a>
          <button type="button" onClick={() => downloadJson(run)} className={exportLink}>
            Download data
          </button>
        </div>
      </div>

      <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} className="px-4 py-7 lg:px-6">
        {tab === "memo" && <ResearchMemoView run={run} />}
        {tab === "forecast" && <TrajectoryChart trajectory={run.trajectory} />}
        {tab === "quotes" && <QuotesView quotes={run.discrepancies} />}
        {tab === "figures" && <FiguresView run={run} />}
        {tab === "code" && <SandboxViewer artifacts={run.sandbox_artifacts} />}
      </div>
    </section>
  );
}
