import type { AgentId } from "./types";

export interface AgentSpec {
  id: AgentId;
  name: string;
  /** What does the work: plain rules, a sandboxed script, or a language model. */
  engine: "Rules" | "Script" | "Model";
  job: string;
}

/** Lane order follows the pipeline, so work reads top-left to bottom-right. */
export const AGENTS: AgentSpec[] = [
  { id: "data_scout", name: "Data Scout", engine: "Rules", job: "Pulls filings, prices and disclosures" },
  { id: "macro_economist", name: "Macro Economist", engine: "Rules", job: "Reads central bank rates, the rupee and tourism" },
  { id: "news_sentiment", name: "News Sentiment", engine: "Model", job: "Scores the tone of local headlines" },
  { id: "quant_analyst", name: "Quant Analyst", engine: "Script", job: "Computes ratios and margins" },
  { id: "valuation_modeler", name: "Valuation Modeler", engine: "Script", job: "Prices the share by cash flow and peers" },
  { id: "commentary_auditor", name: "Commentary Auditor", engine: "Model", job: "Tests what management said against the numbers" },
  { id: "trajectory_simulator", name: "Trajectory Simulator", engine: "Script", job: "Simulates 500 price paths over 90 days" },
  { id: "risk_advocate", name: "Risk Advocate", engine: "Model", job: "Argues the case against buying" },
  { id: "memo_synthesizer", name: "Memo Synthesizer", engine: "Model", job: "Writes the memo from everyone's findings" },
  { id: "math_verifier", name: "Math Verifier", engine: "Rules", job: "Checks every figure, sends back what's wrong" },
];

export const AGENT_BY_ID = Object.fromEntries(AGENTS.map((a) => [a.id, a])) as Record<AgentId, AgentSpec>;
