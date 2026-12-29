"use client";

import { AgentWall } from "@/components/AgentWall";
import { AGENTS, AGENT_BY_ID } from "@/lib/agents";
import { duration } from "@/lib/format";
import { ACTIVE_PHASES, PHASE_LABEL, type Handoff, type RunState } from "@/lib/run-state";
import type { AgentId } from "@/lib/types";
import { useEffect, useRef, useState } from "react";

const LANE = 42;
const AXIS = 26;
const PAD = 14;
const H = AXIS + AGENTS.length * LANE;
/** Steps a normal run takes. Keeps the scale steady until the real count is known. */
const EXPECTED_STEPS = 58;

const LANE_OF = Object.fromEntries(AGENTS.map((a, i) => [a.id, i])) as Record<AgentId, number>;

interface RunBoardProps {
  state: RunState;
  /** Elapsed ms at every step received so far. */
  times: number[];
  /** Steps shown so far. */
  shown: number;
  finished: boolean;
  playing: boolean;
  onScrub: (step: number) => void;
  onReplay: () => void;
  onPause: () => void;
  selected: AgentId | null;
  onSelect: (id: AgentId | null) => void;
}

export function RunBoard(props: RunBoardProps) {
  const { state, times, shown, finished, playing, selected } = props;
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [view, setView] = useState<"wall" | "timeline">("wall");
  const [hover, setHover] = useState<Handoff | null>(null);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const total = finished ? times.length : Math.max(times.length, EXPECTED_STEPS);
  const x = (step: number) => PAD + (step / Math.max(1, total - 1)) * (width - PAD * 2);
  const y = (id: AgentId) => AXIS + LANE_OF[id] * LANE + LANE / 2;
  const head = Math.max(0, shown - 1);
  const empty = times.length === 0;
  const runMs = times[times.length - 1] ?? 0;
  const busy = AGENTS.filter((a) => ACTIVE_PHASES.includes(state.agents[a.id]?.phase ?? "idle"));

  // Mark where the clock really moved. Steps in between happened in the same few milliseconds.
  const ticks: Array<{ step: number; ms: number }> = [];
  for (let i = 1; i < shown; i++) {
    if (times[i] - times[i - 1] < 40) continue;
    const prev = ticks[ticks.length - 1];
    ticks.push({ step: i, ms: times[i] });
    if (prev && x(i) - x(prev.step) < 54) ticks.splice(-2, 1);
  }

  const touches = (h: Handoff) =>
    !selected || h.message.from_agent === selected || h.message.to_agent === selected;

  const scrubber = (
    <input
      type="range"
      className="scrub"
      aria-label="Step through the run"
      min={1}
      max={Math.max(1, total)}
      value={Math.max(1, shown)}
      disabled={!finished}
      onChange={(e) => props.onScrub(Number(e.target.value))}
    />
  );

  const clock = shown > 0 ? times[head] : 0;

  return (
    <section aria-labelledby="board-title" className="min-w-0 rounded-[3px] bg-panel">
      <div className="flex min-h-12 flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2">
        <h2 id="board-title" className="text-base font-bold">
          Run board
        </h2>
        <p className="mr-auto text-mute" aria-live="polite">
          {empty
            ? "Ten agents, one memo. Pick an agent to see its work."
            : finished
              ? `${shown} of ${times.length} steps. The run took ${duration(runMs)}${runMs < 10_000 ? ", slowed down here so you can follow it" : ""}.`
              : busy.length > 0
                ? `Working now: ${busy.map((a) => a.name).join(", ")}`
                : "Passing work along"}
        </p>
        <div role="group" aria-label="View" className="flex gap-4">
          {(["wall", "timeline"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`border-b-2 py-1 ${view === v ? "border-ink font-bold" : "border-transparent text-mute hover:text-ink"}`}
            >
              {v === "wall" ? "Wall" : "Timeline"}
            </button>
          ))}
        </div>
        {finished && (
          <button
            type="button"
            onClick={playing ? props.onPause : props.onReplay}
            className="rounded-[3px] border border-ink px-3 py-1 font-semibold hover:bg-ink hover:text-panel active:translate-y-px"
          >
            {playing ? "Pause" : shown < times.length ? "Continue" : "Replay"}
          </button>
        )}
      </div>

      {view === "wall" ? (
        <>
          <AgentWall state={state} shown={shown} playing={playing} selected={selected} onSelect={props.onSelect} />
          <div className="flex items-center gap-4 px-4 py-1.5">
            <span className="w-28 text-[13px] text-mute">Clock {duration(clock)}</span>
            {scrubber}
          </div>
        </>
      ) : (
      <div className="overflow-x-auto border-t border-rule">
        <div className="grid min-w-[760px] grid-cols-[172px_minmax(0,1fr)_132px]">
          <div className="sticky left-0 z-10 bg-panel" style={{ paddingTop: AXIS }}>
            {AGENTS.map((a) => {
              const phase = state.agents[a.id]?.phase ?? "idle";
              const on = selected === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => props.onSelect(on ? null : a.id)}
                  style={{ height: LANE }}
                  className={`flex w-full items-center gap-2 border-t border-rule/60 pr-2 pl-4 text-left ${
                    ACTIVE_PHASES.includes(phase)
                      ? "bg-signal font-bold"
                      : on
                        ? "bg-ink text-panel"
                        : "font-medium hover:bg-well"
                  }`}
                >
                  <span className="truncate">{a.name}</span>
                </button>
              );
            })}
          </div>

          <div ref={plotRef} className="relative" style={{ height: H }}>
            <svg width={width} height={H} className="block" role="img" aria-label="Agent activity and handoffs, step by step">
              {AGENTS.map((a, i) => (
                <g key={a.id}>
                  <rect
                    x={0}
                    y={AXIS + i * LANE}
                    width={width}
                    height={LANE}
                    className={
                      ACTIVE_PHASES.includes(state.agents[a.id]?.phase ?? "idle")
                        ? "fill-signal/40"
                        : selected === a.id
                          ? "fill-white"
                          : i % 2
                            ? "fill-panel"
                            : "fill-well"
                    }
                  />
                  {empty && (
                    <text x={PAD} y={AXIS + i * LANE + LANE / 2 + 5} className="fill-mute text-sm">
                      {a.job}
                    </text>
                  )}
                </g>
              ))}

              {ticks.map((t) => (
                <g key={t.step}>
                  <line x1={x(t.step)} x2={x(t.step)} y1={AXIS - 6} y2={H} className="stroke-rule" />
                  <text x={x(t.step)} y={14} textAnchor="middle" className="fill-mute text-xs">
                    {duration(t.ms)}
                  </text>
                </g>
              ))}

              {state.spans.map((s, i) => {
                const end = s.to ?? head;
                return (
                  <rect
                    key={i}
                    x={x(s.from) - 3}
                    y={y(s.agent) - 7}
                    width={Math.max(6, x(end) - x(s.from) + 6)}
                    height={14}
                    rx={2}
                    className={
                      s.to === null
                        ? "fill-signal stroke-ink"
                        : s.rejected
                          ? "fill-fault"
                          : "fill-ink"
                    }
                  />
                );
              })}

              {state.handoffs.map((h) => {
                const from = y(h.message.from_agent);
                const to = y(h.message.to_agent);
                const dir = to > from ? 1 : -1;
                const px = x(h.step);
                const isNew = h.step === head && playing;
                const lit = hover === h || touches(h);
                const tone = h.rejected ? "stroke-fault fill-fault" : "stroke-ink fill-ink";
                return (
                  <g
                    key={h.message.id}
                    className={tone}
                    opacity={lit ? 1 : 0.13}
                    onMouseEnter={() => setHover(h)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <line x1={px} x2={px} y1={from} y2={to} strokeWidth={12} stroke="transparent" />
                    <line
                      x1={px}
                      x2={px}
                      y1={from}
                      y2={to - dir * 6}
                      pathLength={1}
                      strokeWidth={hover === h || h.rejected ? 2.5 : 1.25}
                      className={isNew ? "handoff-new" : undefined}
                    />
                    <circle cx={px} cy={from} r={3} stroke="none" />
                    <path d={`M${px - 4} ${to - dir * 7}h8l-4 ${dir * 7}z`} stroke="none" />
                  </g>
                );
              })}

              {!empty && !(finished && shown === times.length) && (
                <line x1={x(head)} x2={x(head)} y1={AXIS - 6} y2={H} className="stroke-forecast" strokeWidth={1.5} />
              )}
            </svg>

            {hover && (
              <div
                className="pointer-events-none absolute z-20 w-64 rounded-[3px] bg-ink px-3 py-2 text-[13px] text-panel"
                style={{
                  left: Math.min(Math.max(0, x(hover.step) + 10), Math.max(0, width - 260)),
                  top: Math.min(
                    (y(hover.message.from_agent) + y(hover.message.to_agent)) / 2 - 24,
                    H - 100,
                  ),
                }}
              >
                <strong className="block">
                  {AGENT_BY_ID[hover.message.from_agent].name} to {AGENT_BY_ID[hover.message.to_agent].name}
                </strong>
                <span className="line-clamp-4">{hover.message.summary}</span>
              </div>
            )}
          </div>

          <div style={{ paddingTop: AXIS }}>
            {AGENTS.map((a) => {
              const agent = state.agents[a.id];
              const phase = agent?.phase ?? "idle";
              return (
                <div
                  key={a.id}
                  style={{ height: LANE }}
                  className={`flex flex-col justify-center border-t border-rule/60 pr-4 pl-3 text-[13px] leading-tight ${
                    phase === "idle" ? "text-mute" : ""
                  } ${phase === "rejected" || phase === "failed" ? "font-bold text-fault" : ""}`}
                >
                  {empty ? (
                    a.engine === "Model" ? "Language model" : a.engine === "Script" ? "Sandboxed code" : "Fixed rules"
                  ) : (
                    <>
                      <span>{PHASE_LABEL[phase]}</span>
                      {agent && agent.busyMs > 0 && (
                        <span className="narrow font-normal text-mute">
                          {duration(agent.busyMs)}
                          {state.tokens?.by_agent[a.id]
                            ? `, ${state.tokens.by_agent[a.id].toLocaleString("en-US")} tokens`
                            : ""}
                        </span>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sticky left-0 z-10 flex items-center border-t border-rule bg-panel pl-4 text-[13px] text-mute">
            {empty ? "" : `Clock ${duration(clock)}`}
          </div>
          <div className="border-t border-rule py-1" style={{ paddingInline: PAD - 5 }}>
            {scrubber}
          </div>
          <div className="border-t border-rule" />
        </div>
      </div>
      )}
    </section>
  );
}
