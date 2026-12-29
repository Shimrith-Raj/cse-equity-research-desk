"use client";

import type { AuthStatusResponse, CompanySummary, TokenUsage } from "@/lib/types";
import { Bug, Cpu, Loader2, Play, ShieldCheck, UserCheck, Zap } from "lucide-react";

interface TopBarProps {
  companies: CompanySummary[];
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  dataMode: "hybrid" | "fixture";
  onChangeDataMode: (mode: "hybrid" | "fixture") => void;
  injectError: boolean;
  onToggleInjectError: () => void;
  isRunning: boolean;
  onRun: () => void;
  tokenUsage: TokenUsage;
  auth: AuthStatusResponse | null;
  onOpenAuth: () => void;
}

export function TopBar({
  companies,
  selectedTicker,
  onSelectTicker,
  dataMode,
  onChangeDataMode,
  injectError,
  onToggleInjectError,
  isRunning,
  onRun,
  tokenUsage,
  auth,
  onOpenAuth,
}: TopBarProps) {
  const activeAccountLabel =
    auth?.llm_mode === "live"
      ? auth.hub_model.split("/").pop() || "Live Model"
      : "Demo ($0)";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070B14]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-slate-100">
                CSE Equity Research Desk
              </h1>
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
                10 AGENTS
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              AST Sandbox · Historical-Graph Predictor · Zero-Hallucination Math Audit
            </p>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Ticker Selector */}
          <select
            value={selectedTicker}
            onChange={(e) => onSelectTicker(e.target.value)}
            disabled={isRunning}
            className="h-9 rounded-lg border border-slate-700 bg-slate-900 px-3 font-mono text-xs font-semibold text-slate-100 outline-none transition hover:border-cyan-500/60 focus:border-cyan-400"
          >
            {companies.map((c) => (
              <option key={c.ticker} value={c.ticker}>
                {c.ticker} — {c.name.split(" ")[0]} (LKR {c.share_price_lkr.toFixed(2)})
              </option>
            ))}
          </select>

          {/* Data Mode */}
          <div className="flex h-9 rounded-lg border border-slate-700 bg-slate-900 p-0.5 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => onChangeDataMode("hybrid")}
              className={`rounded-md px-2.5 transition ${
                dataMode === "hybrid"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Live+Hybrid
            </button>
            <button
              type="button"
              onClick={() => onChangeDataMode("fixture")}
              className={`rounded-md px-2.5 transition ${
                dataMode === "fixture"
                  ? "bg-slate-700 text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Fixture
            </button>
          </div>

          {/* Inject Error Self-Heal Toggle */}
          <button
            type="button"
            onClick={onToggleInjectError}
            title="Inject a deliberate numeric error in Attempt 1 to watch the Math Verifier catch and self-heal it"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition ${
              injectError
                ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200"
            }`}
          >
            <Bug className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Self-Heal Demo</span>
          </button>

          {/* Token Efficiency Pill */}
          <div
            className="hidden h-9 items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 font-mono text-[11px] lg:flex"
            title="Live LLM token consumption vs estimated tokens saved by Python sandbox offload"
          >
            <Zap className="h-3.5 w-3.5 text-emerald-400" />
            <span className="tabular-nums font-semibold text-slate-100">
              {tokenUsage.total_tokens.toLocaleString()} tok
            </span>
            <span className="text-slate-600">|</span>
            <span className="tabular-nums text-emerald-400">
              -{tokenUsage.tokens_saved_by_sandbox.toLocaleString()} saved
            </span>
            <span className="text-slate-600">|</span>
            <span className="tabular-nums text-cyan-300">
              ${tokenUsage.estimated_cost_usd.toFixed(4)}
            </span>
          </div>

          {/* Accounts Button */}
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition hover:border-cyan-500/60 hover:text-white"
          >
            <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden md:inline">{activeAccountLabel}</span>
            <span className="md:hidden">Accounts</span>
          </button>

          {/* Run Button */}
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            className="flex h-9 items-center gap-2 rounded-lg bg-cyan-500 px-4 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Running Desk...
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                Run 10-Agent Desk
              </>
            )}
          </button>
        </div>
      </div>

      {/* Subtle trust strip */}
      <div className="flex items-center justify-center gap-4 border-t border-slate-800/60 bg-[#0A101D] py-1 text-[10px] font-mono text-slate-400">
        <span className="flex items-center gap-1 text-emerald-400">
          <ShieldCheck className="h-3 w-3" /> 6/10 Agents Run at 0 LLM Tokens (Deterministic / AST Sandbox)
        </span>
        <span className="hidden text-slate-600 sm:inline">•</span>
        <span className="hidden sm:inline">
          Models Reason · Sandbox Computes · Graph Orchestrates · Verifier Audits
        </span>
      </div>
    </header>
  );
}
