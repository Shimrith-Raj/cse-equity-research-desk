"use client";

import { AgentNetworkGraph } from "@/components/AgentNetworkGraph";
import { AuthModal } from "@/components/AuthModal";
import { DiscrepancyPanel } from "@/components/DiscrepancyPanel";
import { MacroTickerTape } from "@/components/MacroTickerTape";
import { ResearchMemoView } from "@/components/ResearchMemoView";
import { SandboxViewer } from "@/components/SandboxViewer";
import { TopBar } from "@/components/TopBar";
import { TrajectoryChart } from "@/components/TrajectoryChart";
import {
  fetchAuthStatus,
  fetchCompanies,
  fetchMacro,
  startResearchRun,
  subscribeToRunStream,
} from "@/lib/api";
import type {
  AgentMessage,
  AuthStatusResponse,
  CompanySummary,
  MacroSnapshot,
  PipelineEvent,
  RunResult,
  SandboxArtifact,
  TokenUsage,
  TrajectorySimulation,
} from "@/lib/types";
import { useCallback, useEffect, useRef, useState } from "react";

const EMPTY_TOKENS: TokenUsage = {
  prompt_tokens: 0,
  completion_tokens: 0,
  total_tokens: 0,
  estimated_cost_usd: 0,
  tokens_saved_by_sandbox: 0,
  by_agent: {},
};

export default function HomePage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [macro, setMacro] = useState<MacroSnapshot | null>(null);
  const [auth, setAuth] = useState<AuthStatusResponse | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const [selectedTicker, setSelectedTicker] = useState("JKH.N0000");
  const [dataMode, setDataMode] = useState<"hybrid" | "fixture">("hybrid");
  const [injectError, setInjectError] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [outputs, setOutputs] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [artifacts, setArtifacts] = useState<SandboxArtifact[]>([]);
  const [trajectory, setTrajectory] = useState<TrajectorySimulation | null>(null);
  const [tokens, setTokens] = useState<TokenUsage>(EMPTY_TOKENS);
  const [runResult, setRunResult] = useState<RunResult | null>(null);

  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    Promise.all([fetchCompanies(), fetchMacro("hybrid"), fetchAuthStatus()])
      .then(([comp, mac, au]) => {
        setCompanies(comp);
        setMacro(mac);
        setAuth(au);
      })
      .catch((err) => {
        setErrorMsg(
          `Cannot reach backend API at http://127.0.0.1:8000 (${err instanceof Error ? err.message : "offline"}). Start it with: cd backend && uv run cse-desk serve`
        );
      });
    return () => {
      esRef.current?.close();
    };
  }, []);

  const handleRun = useCallback(async () => {
    esRef.current?.close();
    setIsRunning(true);
    setErrorMsg(null);
    setStatuses({});
    setOutputs({});
    setMessages([]);
    setArtifacts([]);
    setTrajectory(null);
    setTokens(EMPTY_TOKENS);
    setRunResult(null);

    try {
      const started = await startResearchRun({
        ticker: selectedTicker,
        data_mode: dataMode,
        inject_error_demo: injectError,
        force_refresh: true,
      });

      const es = subscribeToRunStream(
        started.run_id,
        (ev: PipelineEvent) => {
          if (ev.event_type === "agent_status" && ev.agent_id) {
            setStatuses((prev) => ({ ...prev, [ev.agent_id!]: ev.status || "running" }));
            if (ev.summary) {
              setOutputs((prev) => ({ ...prev, [ev.agent_id!]: ev.summary }));
            }
          } else if (ev.event_type === "agent_message") {
            const msg = ev.payload as unknown as AgentMessage;
            setMessages((prev) => [...prev, msg]);
          } else if (ev.event_type === "sandbox_result") {
            const art = ev.payload as unknown as SandboxArtifact;
            setArtifacts((prev) => [...prev, art]);
          } else if (ev.event_type === "trajectory_ready") {
            setTrajectory(ev.payload as unknown as TrajectorySimulation);
          } else if (ev.event_type === "token_update") {
            setTokens(ev.payload as unknown as TokenUsage);
          } else if (ev.event_type === "run_completed") {
            const finalRun = ev.payload as unknown as RunResult;
            setRunResult(finalRun);
            setStatuses(finalRun.agent_statuses);
            setOutputs(finalRun.agent_outputs);
            setMessages(finalRun.messages);
            setArtifacts(finalRun.sandbox_artifacts);
            setTrajectory(finalRun.trajectory);
            setTokens(finalRun.token_usage);
            setMacro(finalRun.macro);
            setIsRunning(false);
          } else if (ev.event_type === "run_error") {
            setErrorMsg(ev.summary || "Pipeline execution failed.");
            setIsRunning(false);
          }
        },
        () => {
          setIsRunning(false);
        }
      );
      esRef.current = es;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to launch pipeline.");
      setIsRunning(false);
    }
  }, [selectedTicker, dataMode, injectError]);

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      <TopBar
        companies={companies}
        selectedTicker={selectedTicker}
        onSelectTicker={setSelectedTicker}
        dataMode={dataMode}
        onChangeDataMode={setDataMode}
        injectError={injectError}
        onToggleInjectError={() => setInjectError((v) => !v)}
        isRunning={isRunning}
        onRun={handleRun}
        tokenUsage={tokens}
        auth={auth}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <MacroTickerTape macro={macro} />

      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5">
        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Hero 1: Animated 10-Agent Communication Network */}
        <AgentNetworkGraph
          statuses={statuses}
          outputs={outputs}
          messages={messages}
          tokensByAgent={tokens.by_agent}
          isRunning={isRunning}
        />

        {/* Hero 2: Historical-Graph-Trained Trajectory Simulator & "How the Model Predicts" */}
        <TrajectoryChart trajectory={trajectory} ticker={selectedTicker} />

        {/* Row 3: AST Code Sandbox + Management vs Reality Discrepancies */}
        <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
          <SandboxViewer artifacts={artifacts} metrics={runResult?.metrics || []} />
          <DiscrepancyPanel discrepancies={runResult?.discrepancies || []} />
        </div>

        {/* Row 4: Full Cited Equity Research Memo + Math Verification Scorecard */}
        <ResearchMemoView run={runResult} />
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        auth={auth}
        onAuthChange={setAuth}
      />
    </div>
  );
}
