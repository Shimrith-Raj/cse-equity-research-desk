import type {
  AgentId,
  AgentMessage,
  PipelineEvent,
  RunResult,
  SandboxArtifact,
  TokenUsage,
  TrajectorySimulation,
} from "./types";

export type Phase =
  | "idle"
  | "working"
  | "script"
  | "waiting"
  | "rewriting"
  | "rejected"
  | "done"
  | "failed";

export const PHASE_LABEL: Record<Phase, string> = {
  idle: "Idle",
  working: "Working",
  script: "Running code",
  waiting: "Waiting on check",
  rewriting: "Rewriting",
  rejected: "Sent it back",
  done: "Done",
  failed: "Failed",
};

export const ACTIVE_PHASES: Phase[] = ["working", "script", "rewriting"];

export interface Span {
  agent: AgentId;
  from: number;
  /** null while the agent is still on it */
  to: number | null;
  rejected: boolean;
}

export interface Handoff {
  step: number;
  message: AgentMessage;
  rejected: boolean;
}

export interface AgentState {
  phase: Phase;
  output: string;
  busyMs: number;
}

export interface RunState {
  agents: Partial<Record<AgentId, AgentState>>;
  spans: Span[];
  handoffs: Handoff[];
  artifacts: SandboxArtifact[];
  trajectory: TrajectorySimulation | null;
  tokens: TokenUsage | null;
  result: RunResult | null;
}

/** Events that take up a step on the board. The rest only carry data. */
export function isStep(ev: PipelineEvent): boolean {
  return (
    ev.event_type === "agent_status" ||
    ev.event_type === "agent_message" ||
    ev.event_type === "sandbox_result"
  );
}

/** Elapsed ms at each step. Some events are stamped to the whole second, so never go backwards. */
export function stepTimes(events: PipelineEvent[]): number[] {
  const steps = events.filter(isStep);
  if (steps.length === 0) return [];
  const t0 = Date.parse(steps[0].timestamp);
  let last = 0;
  return steps.map((ev) => {
    last = Math.max(last, Date.parse(ev.timestamp) - t0);
    return last;
  });
}

/** Rebuild the desk as it stood after `cursor` events. Replay and live use the same path. */
export function deriveRun(events: PipelineEvent[], cursor: number): RunState {
  const state: RunState = {
    agents: {},
    spans: [],
    handoffs: [],
    artifacts: [],
    trajectory: null,
    tokens: null,
    result: null,
  };
  const open = new Map<AgentId, Span>();
  let step = -1;

  const close = (id: AgentId, rejected = false) => {
    const span = open.get(id);
    if (!span) return;
    span.to = step;
    span.rejected = rejected;
    open.delete(id);
  };

  for (const ev of events.slice(0, cursor)) {
    if (isStep(ev)) step += 1;
    const id = ev.agent_id;

    if (ev.event_type === "agent_status" && id) {
      const agent = (state.agents[id] ??= { phase: "idle", output: "", busyMs: 0 });
      if (ev.summary) agent.output = ev.summary;
      agent.busyMs += ev.latency_ms ?? 0;

      if (ev.status === "verified" || ev.status === "failed") {
        close(id, ev.status === "failed");
        agent.phase = ev.status === "failed" ? "failed" : "done";
      } else if (id === "math_verifier" && ev.status === "retrying") {
        close(id, true);
        agent.phase = "rejected";
      } else {
        agent.phase =
          ev.status === "sandbox" ? "script" : ev.status === "retrying" ? "rewriting" : "working";
        if (!open.has(id)) {
          const span: Span = { agent: id, from: step, to: null, rejected: false };
          open.set(id, span);
          state.spans.push(span);
        }
      }
    } else if (ev.event_type === "agent_message") {
      const message = ev.payload as unknown as AgentMessage;
      const rejected =
        message.kind === "audit_feedback" && state.agents.math_verifier?.phase === "rejected";
      state.handoffs.push({ step, message, rejected });
      if (message.from_agent === "memo_synthesizer" && message.to_agent === "math_verifier") {
        close("memo_synthesizer");
        const memo = state.agents.memo_synthesizer;
        if (memo) memo.phase = "waiting";
      }
    } else if (ev.event_type === "sandbox_result") {
      state.artifacts.push(ev.payload as unknown as SandboxArtifact);
    } else if (ev.event_type === "trajectory_ready") {
      state.trajectory = ev.payload as unknown as TrajectorySimulation;
    } else if (ev.event_type === "token_update") {
      state.tokens = ev.payload as unknown as TokenUsage;
    } else if (ev.event_type === "run_completed") {
      state.result = ev.payload as unknown as RunResult;
      state.tokens = state.result.token_usage;
    }
  }
  return state;
}
