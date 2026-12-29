"use client";

import type { AgentId, AgentMessage, AgentStatus } from "@/lib/types";
import {
  Activity,
  ArrowRight,
  Cpu,
  Database,
  FileSearch,
  Globe,
  Newspaper,
  Scale,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";

interface NodeSpec {
  id: AgentId;
  label: string;
  shortRole: string;
  tier: "deterministic" | "sandbox" | "specialist" | "hub";
  x: number;
  y: number;
}

const CX = 410;
const CY = 250;

const NODES: NodeSpec[] = [
  // Central Hub Model
  { id: "memo_synthesizer", label: "Memo Synthesizer", shortRole: "Central Hub Model", tier: "hub", x: CX, y: CY },
  // Ring of 9 specialist agents arranged radially around the Hub
  { id: "data_scout", label: "Data Scout", shortRole: "CSE FactLedger", tier: "deterministic", x: 115, y: 120 },
  { id: "macro_economist", label: "Macro Economist", shortRole: "CBSL / FX / Tourism", tier: "deterministic", x: 115, y: 255 },
  { id: "news_sentiment", label: "News Sentiment", shortRole: "Tone & Catalysts", tier: "specialist", x: 115, y: 390 },
  { id: "quant_analyst", label: "Quant Analyst", shortRole: "AST Ratio Sandbox", tier: "sandbox", x: 285, y: 70 },
  { id: "valuation_modeler", label: "Valuation Modeler", shortRole: "Sandbox DCF/Peers", tier: "sandbox", x: 535, y: 70 },
  { id: "trajectory_simulator", label: "Trajectory Sim", shortRole: "AR(1)+EWMA 500p", tier: "sandbox", x: 705, y: 165 },
  { id: "commentary_auditor", label: "Commentary Audit", shortRole: "Mgmt vs Reality", tier: "specialist", x: 285, y: 430 },
  { id: "risk_advocate", label: "Risk Advocate", shortRole: "Devil's Advocate", tier: "specialist", x: 535, y: 430 },
  { id: "math_verifier", label: "Math Verifier", shortRole: "Self-Heal Audit", tier: "deterministic", x: 705, y: 345 },
];

const EDGES: Array<[AgentId, AgentId]> = [
  ["data_scout", "quant_analyst"],
  ["data_scout", "trajectory_simulator"],
  ["data_scout", "commentary_auditor"],
  ["data_scout", "memo_synthesizer"],
  ["macro_economist", "valuation_modeler"],
  ["macro_economist", "risk_advocate"],
  ["macro_economist", "memo_synthesizer"],
  ["news_sentiment", "trajectory_simulator"],
  ["news_sentiment", "memo_synthesizer"],
  ["quant_analyst", "valuation_modeler"],
  ["quant_analyst", "commentary_auditor"],
  ["quant_analyst", "risk_advocate"],
  ["quant_analyst", "memo_synthesizer"],
  ["valuation_modeler", "trajectory_simulator"],
  ["valuation_modeler", "risk_advocate"],
  ["valuation_modeler", "memo_synthesizer"],
  ["trajectory_simulator", "risk_advocate"],
  ["trajectory_simulator", "memo_synthesizer"],
  ["commentary_auditor", "risk_advocate"],
  ["commentary_auditor", "memo_synthesizer"],
  ["risk_advocate", "memo_synthesizer"],
  ["memo_synthesizer", "math_verifier"],
  ["math_verifier", "memo_synthesizer"],
];

function nodeIcon(id: AgentId) {
  switch (id) {
    case "data_scout":
      return Database;
    case "macro_economist":
      return Globe;
    case "news_sentiment":
      return Newspaper;
    case "quant_analyst":
      return Activity;
    case "valuation_modeler":
      return Scale;
    case "trajectory_simulator":
      return TrendingUp;
    case "commentary_auditor":
      return FileSearch;
    case "risk_advocate":
      return ShieldAlert;
    case "memo_synthesizer":
      return Cpu;
    case "math_verifier":
      return ShieldCheck;
  }
}

function statusStroke(status: AgentStatus, tier: NodeSpec["tier"]): string {
  if (status === "running") return "#22d3ee";
  if (status === "sandbox") return "#a78bfa";
  if (status === "retrying") return "#fbbf24";
  if (status === "failed") return "#fb7185";
  if (status === "verified") return tier === "hub" ? "#38bdf8" : "#10b981";
  return tier === "hub" ? "#0284c7" : "#334155";
}

function edgeColor(kind?: AgentMessage["kind"]): string {
  switch (kind) {
    case "audit_feedback":
      return "#fbbf24";
    case "critique":
      return "#fb7185";
    case "synthesis":
      return "#38bdf8";
    case "analysis":
      return "#a78bfa";
    default:
      return "#10b981";
  }
}

function curvePath(a: NodeSpec, b: NodeSpec): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const offset = a.id === "math_verifier" && b.id === "memo_synthesizer" ? 36 : -18;
  const len = Math.max(1, Math.hypot(dx, dy));
  const cx = mx + (-dy / len) * offset;
  const cy = my + (dx / len) * offset;
  return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
}

interface AgentNetworkGraphProps {
  statuses: Record<string, string>;
  outputs: Record<string, string>;
  messages: AgentMessage[];
  tokensByAgent: Record<string, number>;
  isRunning: boolean;
}

export function AgentNetworkGraph({
  statuses,
  outputs,
  messages,
  tokensByAgent,
  isRunning,
}: AgentNetworkGraphProps) {
  const [selectedId, setSelectedId] = useState<AgentId>("memo_synthesizer");

  const nodeMap = useMemo(() => {
    const map = {} as Record<AgentId, NodeSpec>;
    for (const n of NODES) map[n.id] = n;
    return map;
  }, []);

  const activeEdgeKeys = useMemo(() => {
    const recent = messages.slice(-10);
    const map = new Map<string, AgentMessage["kind"]>();
    for (const m of recent) {
      map.set(`${m.from_agent}->${m.to_agent}`, m.kind);
    }
    return map;
  }, [messages]);

  const selectedNode = nodeMap[selectedId];
  const selectedMessages = useMemo(
    () =>
      messages
        .filter((m) => m.from_agent === selectedId || m.to_agent === selectedId)
        .slice(-8)
        .reverse(),
    [messages, selectedId]
  );

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#0C1220] p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isRunning ? "animate-pulse bg-cyan-400" : "bg-emerald-400"
              }`}
            />
            Live 10-Agent Communication Network
          </h2>
          <p className="text-[11px] text-slate-400">
            Click any agent node to inspect its role, token usage, and real-time inter-agent messages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Data / Verified
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-violet-400" /> AST Sandbox (0 tok)
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> Critique
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Self-Heal Loop
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Interactive SVG Network Diagram */}
        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-[#070B14]">
          <svg
            viewBox="0 0 820 500"
            className="h-[360px] w-full sm:h-[420px]"
            role="img"
            aria-label="10-agent equity research network diagram"
          >
            <defs>
              <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
              </radialGradient>
              <filter id="glow">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Subtle grid */}
            <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="#1e293b"
                strokeOpacity="0.28"
                strokeWidth="0.6"
              />
            </pattern>
            <rect width="820" height="500" fill="url(#grid)" />

            {/* Central hub aura */}
            <circle cx={CX} cy={CY} r="105" fill="url(#hubGlow)" />

            {/* Edges */}
            {EDGES.map(([fromId, toId]) => {
              const a = nodeMap[fromId];
              const b = nodeMap[toId];
              const key = `${fromId}->${toId}`;
              const activeKind = activeEdgeKeys.get(key);
              const isSelectedEdge = fromId === selectedId || toId === selectedId;
              const d = curvePath(a, b);
              const stroke = activeKind
                ? edgeColor(activeKind)
                : isSelectedEdge
                  ? "#475569"
                  : "#1e293b";

              return (
                <g key={key}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={activeKind ? 2 : isSelectedEdge ? 1.4 : 1}
                    strokeOpacity={activeKind ? 0.9 : isSelectedEdge ? 0.85 : 0.65}
                    strokeDasharray={fromId === "math_verifier" ? "5 4" : undefined}
                  />
                  {activeKind && (
                    <circle r="4" fill={edgeColor(activeKind)} filter="url(#glow)">
                      <animateMotion dur="1.4s" repeatCount="indefinite" path={d} />
                    </circle>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {NODES.map((node) => {
              const st = (statuses[node.id] || "idle") as AgentStatus;
              const isSelected = node.id === selectedId;
              const isHub = node.tier === "hub";
              const r = isHub ? 42 : 28;
              const stroke = statusStroke(st, node.tier);
              const tok = tokensByAgent[node.id] || 0;
              const Icon = nodeIcon(node.id);

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x}, ${node.y})`}
                  onClick={() => setSelectedId(node.id)}
                  className="cursor-pointer"
                >
                  {(st === "running" || st === "sandbox" || st === "retrying") && (
                    <circle
                      r={r + 8}
                      fill="none"
                      stroke={stroke}
                      strokeWidth="1.5"
                      opacity="0.55"
                    >
                      <animate
                        attributeName="r"
                        values={`${r + 2};${r + 16};${r + 2}`}
                        dur="1.5s"
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.8;0.05;0.8"
                        dur="1.5s"
                        repeatCount="indefinite"
                      />
                    </circle>
                  )}
                  <circle
                    r={r}
                    fill={isHub ? "#0c2238" : "#0f172a"}
                    stroke={isSelected ? "#ffffff" : stroke}
                    strokeWidth={isSelected ? 2.6 : isHub ? 2.5 : 1.8}
                  />
                  <foreignObject x={-12} y={-12} width="24" height="24" className="pointer-events-none">
                    <div className="flex h-full w-full items-center justify-center">
                      <Icon
                        className="h-5 w-5"
                        style={{ color: stroke }}
                      />
                    </div>
                  </foreignObject>
                  {/* Token pill */}
                  <rect
                    x={-26}
                    y={-r - 15}
                    width="52"
                    height="14"
                    rx="7"
                    fill="#090d16"
                    stroke={tok === 0 ? "#10b981" : "#334155"}
                    strokeWidth="0.9"
                  />
                  <text
                    y={-r - 5}
                    textAnchor="middle"
                    fill={tok === 0 ? "#34d399" : "#94a3b8"}
                    fontSize="8.5"
                    fontFamily="var(--font-mono), monospace"
                    fontWeight="600"
                  >
                    {tok === 0 ? "0 tok" : `${tok}t`}
                  </text>
                  {/* Label */}
                  <text
                    y={r + 15}
                    textAnchor="middle"
                    fill="#f1f5f9"
                    fontSize={isHub ? "11.5" : "10"}
                    fontWeight="700"
                  >
                    {node.label}
                  </text>
                  <text
                    y={r + 27}
                    textAnchor="middle"
                    fill="#64748b"
                    fontSize="8.5"
                    fontFamily="var(--font-mono), monospace"
                  >
                    {node.shortRole}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Agent Inspector + Live Message Feed */}
        <div className="flex flex-col rounded-xl border border-slate-800 bg-[#070B14]">
          <div className="border-b border-slate-800 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-100">{selectedNode.label}</div>
                <div className="font-mono text-[10px] text-slate-400">
                  {selectedNode.shortRole} · tier: {selectedNode.tier}
                </div>
              </div>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] uppercase text-cyan-300">
                {statuses[selectedId] || "idle"}
              </span>
            </div>
            <p className="mt-2 rounded-lg bg-slate-900/80 p-2 text-[11px] leading-relaxed text-slate-300">
              {outputs[selectedId] || "Waiting for pipeline trigger..."}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-3" style={{ maxHeight: "290px" }}>
            <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Inter-Agent Messages ({selectedMessages.length})
            </div>
            {selectedMessages.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Run the desk to watch agents correspond in real time.
              </div>
            ) : (
              <div className="space-y-2">
                {selectedMessages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-slate-800/90 bg-slate-900/60 p-2.5 text-[11px]"
                  >
                    <div className="mb-1 flex items-center justify-between gap-1 font-mono text-[10px]">
                      <span className="flex items-center gap-1 text-slate-300">
                        <span className="font-semibold text-cyan-300">
                          {m.from_agent.replace("_", " ")}
                        </span>
                        <ArrowRight className="h-2.5 w-2.5 text-slate-500" />
                        <span className="font-semibold text-emerald-300">
                          {m.to_agent.replace("_", " ")}
                        </span>
                      </span>
                      <span className="text-slate-500">{m.tokens_used}t</span>
                    </div>
                    <p className="text-slate-200">{m.summary}</p>
                    {m.payload_preview && (
                      <p className="mt-1 truncate font-mono text-[9.5px] text-slate-500">
                        {m.payload_preview}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
