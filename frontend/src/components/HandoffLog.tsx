"use client";

import { AGENT_BY_ID } from "@/lib/agents";
import type { RunState } from "@/lib/run-state";
import type { AgentId } from "@/lib/types";

interface HandoffLogProps {
  state: RunState;
  selected: AgentId | null;
  onClear: () => void;
}

/** What passed between agents, newest first. Selecting a lane narrows it to that agent. */
export function HandoffLog({ state, selected, onClear }: HandoffLogProps) {
  const agent = selected ? AGENT_BY_ID[selected] : null;
  const output = selected ? state.agents[selected]?.output : "";
  const rows = state.handoffs
    .filter((h) => !selected || h.message.from_agent === selected || h.message.to_agent === selected)
    .reverse();

  return (
    <aside
      aria-label="Handoffs"
      className="relative min-h-72 rounded-[3px] bg-panel max-xl:h-96"
    >
      <div className="absolute inset-0 flex flex-col">
        <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
          <h2 className="text-base font-bold">{agent ? agent.name : "Handoffs"}</h2>
          {agent ? (
            <button
              type="button"
              onClick={onClear}
              className="underline decoration-rule underline-offset-4 hover:decoration-ink"
            >
              Show all agents
            </button>
          ) : (
            <span className="text-mute">{rows.length > 0 ? rows.length : ""}</span>
          )}
        </div>

        {agent && (
          <div className="border-t border-rule bg-white px-4 py-3">
            <p className="text-mute">{agent.job}</p>
            {output && <p className="mt-1.5 font-medium">{output}</p>}
          </div>
        )}

        <ol className="min-h-0 flex-1 overflow-y-auto border-t border-rule" tabIndex={0}>
          {rows.length === 0 && (
            <li className="px-4 py-4 text-mute">
              {agent ? "Nothing sent or received yet." : "Every message between agents lands here during a run."}
            </li>
          )}
          {rows.map((h) => (
            <li
              key={h.message.id}
              className={`border-b border-rule/60 px-4 py-2 ${h.rejected ? "bg-fault text-white" : ""}`}
            >
              <span className={`narrow block text-[13px] ${h.rejected ? "" : "text-mute"}`}>
                {AGENT_BY_ID[h.message.from_agent].name} to {AGENT_BY_ID[h.message.to_agent].name}
              </span>
              <span className="block leading-snug wrap-anywhere">{h.message.summary}</span>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
