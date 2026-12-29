"use client";

import { AGENTS, AGENT_BY_ID } from "@/lib/agents";
import { CROSS, GLYPHS } from "@/lib/glyphs";
import { ACTIVE_PHASES, PHASE_LABEL, type Handoff, type RunState } from "@/lib/run-state";
import type { AgentId } from "@/lib/types";
import { useEffect, useRef, useState } from "react";

const PITCH = 9;
const ROWS = 56;
const H = ROWS * PITCH;
const MIN_W = 860;
const FLIGHT_S = 0.65;

/** Centre of each panel, as a share of the wall. Work flows left to right. */
const PLACE: Record<AgentId, [number, number]> = {
  data_scout: [0.085, 0.14],
  macro_economist: [0.085, 0.46],
  news_sentiment: [0.085, 0.78],
  quant_analyst: [0.28, 0.27],
  valuation_modeler: [0.475, 0.14],
  commentary_auditor: [0.475, 0.62],
  trajectory_simulator: [0.67, 0.36],
  risk_advocate: [0.67, 0.78],
  memo_synthesizer: [0.88, 0.26],
  math_verifier: [0.88, 0.78],
};

/** Who talks to whom. Shown faintly before a run so the desk isn't blank. */
const WIRES: Array<[AgentId, AgentId]> = [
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

const WHITE = 0;
const YELLOW = 1;
const RED = 2;
const INK = ["#f2f4f3", "#ffd21f", "#ff4a38"];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function layout(cols: number): Record<AgentId, Box> {
  return Object.fromEntries(
    AGENTS.map(({ id }) => {
      const { w, h } = GLYPHS[id];
      const [px, py] = PLACE[id];
      return [id, { x: Math.round(px * cols - w / 2), y: Math.round(py * ROWS - h / 2), w, h }];
    }),
  ) as Record<AgentId, Box>;
}

/** Dots a message passes through, sender's edge to receiver's edge. */
function route(from: Box, to: Box, cols: number): number[] {
  const a = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const b = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  let p: number[];
  if (Math.abs(a.x - b.x) < 6) {
    // Stacked panels: down on one side, back up on the other.
    const down = b.y > a.y;
    const x = a.x + (down ? -4 : 4);
    const y0 = down ? from.y + from.h : from.y - 1;
    const y1 = down ? to.y - 1 : to.y + to.h;
    p = [x, y0, x, y0, x, y1, x, y1];
  } else {
    const x0 = from.x + from.w;
    const x1 = to.x - 1;
    const bend = (x1 - x0) * 0.5;
    p = [x0, a.y, x0 + bend, a.y, x1 - bend, b.y, x1, b.y];
  }
  const cells: number[] = [];
  for (let i = 0; i <= 400; i++) {
    const t = i / 400;
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const x = Math.round(k[0] * p[0] + k[1] * p[2] + k[2] * p[4] + k[3] * p[6]);
    const y = Math.round(k[0] * p[1] + k[1] * p[3] + k[2] * p[5] + k[3] * p[7]);
    const c = y * cols + x;
    if (x >= 0 && x < cols && y >= 0 && y < ROWS && c !== cells[cells.length - 1]) cells.push(c);
  }
  return cells;
}

interface Packet {
  cells: number[];
  /** Next dot along the route to light. */
  at: number;
  start: number;
  color: number;
  to: AgentId;
  final: boolean;
}

interface Wave {
  x: number;
  y: number;
  start: number;
  color: number;
  reach: number;
}

interface AgentWallProps {
  state: RunState;
  shown: number;
  playing: boolean;
  selected: AgentId | null;
  onSelect: (id: AgentId | null) => void;
}

export function AgentWall({ state, shown, playing, selected, onSelect }: AgentWallProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cols, setCols] = useState(116);

  // The animation loop reads the latest props from here instead of restarting on every step.
  const live = useRef({ state, playing, selected });
  const packets = useRef<Packet[]>([]);
  const waves = useRef<Wave[]>([]);
  const wake = useRef<() => void>(() => {});
  const lastShown = useRef(0);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setCols(Math.floor(Math.max(MIN_W, e.contentRect.width) / PITCH)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    live.current = { state, playing, selected };
    const moved = shown - lastShown.current;
    lastShown.current = shown;
    if (moved === 0) {
      // Pausing or picking an agent leaves messages in flight alone.
    } else if (moved !== 1) {
      packets.current = [];
      waves.current = [];
    } else if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const boxes = layout(cols);
      for (const h of state.handoffs) {
        if (h.step !== shown - 1) continue;
        const { from_agent: from, to_agent: to } = h.message;
        packets.current.push({
          cells: route(boxes[from], boxes[to], cols),
          at: 0,
          start: performance.now() / 1000,
          color: h.rejected ? RED : YELLOW,
          to,
          final: from === "math_verifier" && !h.rejected,
        });
      }
    }
    wake.current();
  }, [state, shown, playing, selected, cols]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = cols * PITCH;
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const boxes = layout(cols);
    const routes = new Map<string, number[]>();
    const routeFor = (a: AgentId, b: AgentId) => {
      const key = `${a}>${b}`;
      let r = routes.get(key);
      if (!r) routes.set(key, (r = route(boxes[a], boxes[b], cols)));
      return r;
    };

    // Dots at rest never change, so paint them once.
    const rest = document.createElement("canvas");
    rest.width = canvas.width;
    rest.height = canvas.height;
    const rc = rest.getContext("2d")!;
    rc.scale(dpr, dpr);
    rc.fillStyle = "#15191a";
    rc.fillRect(0, 0, W, H);
    rc.fillStyle = "#262d2e";
    rc.beginPath();
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < cols; x++) {
        const cx = (x + 0.5) * PITCH;
        const cy = (y + 0.5) * PITCH;
        rc.moveTo(cx + 2, cy);
        rc.arc(cx, cy, 2, 0, Math.PI * 2);
      }
    rc.fill();

    const n = cols * ROWS;
    const heat = new Float32Array(n); // fades by itself: trails and shockwaves
    const heatInk = new Uint8Array(n);
    const base = new Float32Array(n); // redrawn every frame: wires and panels
    const baseInk = new Uint8Array(n);
    const inPanel = new Uint8Array(n);
    for (const b of Object.values(boxes))
      for (let y = b.y - 1; y <= b.y + b.h; y++)
        for (let x = b.x - 1; x <= b.x + b.w; x++)
          if (x >= 0 && x < cols && y >= 0 && y < ROWS) inPanel[y * cols + x] = 1;

    const burn = (c: number, v: number, ink: number) => {
      if (inPanel[c] || v <= heat[c]) return;
      heat[c] = v;
      heatInk[c] = ink;
    };
    const lay = (c: number, v: number, ink: number) => {
      if (v <= base[c]) return;
      base[c] = v;
      baseInk[c] = ink;
    };

    let frame = 0;
    let last = performance.now() / 1000;

    const draw = () => {
      frame = 0;
      const now = performance.now() / 1000;
      const dt = Math.min(0.25, now - last);
      last = now;
      const { state: s, playing: moving, selected: pick } = live.current;

      const fade = Math.exp(-dt / 0.24);
      let hot = false;
      for (let c = 0; c < n; c++) {
        heat[c] *= fade;
        if (heat[c] < 0.03) heat[c] = 0;
        else hot = true;
      }

      packets.current = packets.current.filter((p) => {
        const t = (now - p.start) / FLIGHT_S;
        const ease = (v: number) => (v < 0.5 ? 2 * v * v : 1 - (2 - 2 * v) ** 2 / 2);
        const end = Math.floor(ease(Math.min(1, t)) * (p.cells.length - 1));
        // Cover every dot since the last frame, so slow frames don't leave gaps.
        for (; p.at <= end; p.at++) {
          const c = p.cells[p.at];
          const x = c % cols;
          const y = Math.floor(c / cols);
          for (let j = -2; j <= 2; j++)
            for (let i = -2; i <= 2; i++) {
              const d = Math.hypot(i, j);
              if (d > 2.3 || x + i < 0 || x + i >= cols || y + j < 0 || y + j >= ROWS) continue;
              // The core burns longest, which tapers the tail.
              burn(c + j * cols + i, d < 1 ? 1 : d < 1.5 ? 0.7 : 0.35, p.color);
            }
        }
        if (t < 1) return true;
        const b = boxes[p.to];
        waves.current.push({
          x: b.x + b.w / 2,
          y: b.y + b.h / 2,
          start: now,
          color: p.color,
          // The verdict crosses the whole wall. Everything else stays local.
          reach: p.final ? cols : p.color === RED ? 46 : b.w / 2 + 6,
        });
        return false;
      });

      waves.current = waves.current.filter((w) => {
        const r = (now - w.start) * (w.reach > 40 ? 75 : 26);
        if (r > w.reach) return false;
        const strength = 0.9 * (1 - r / w.reach) + 0.1;
        const y0 = Math.max(0, Math.floor(w.y - r - 2));
        const y1 = Math.min(ROWS - 1, Math.ceil(w.y + r + 2));
        const x0 = Math.max(0, Math.floor(w.x - r - 2));
        const x1 = Math.min(cols - 1, Math.ceil(w.x + r + 2));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++)
            if (Math.abs(Math.hypot(x + 0.5 - w.x, y + 0.5 - w.y) - r) < 1) burn(y * cols + x, strength, w.color);
        return true;
      });

      base.fill(0);
      const wire = (a: AgentId, b: AgentId, v: number, ink: number) => {
        const lit = !pick || a === pick || b === pick;
        const strength = pick ? (lit ? 0.45 : 0) : v;
        for (const c of routeFor(a, b)) if (!inPanel[c]) lay(c, strength, ink);
      };
      for (const [a, b] of WIRES) wire(a, b, 0.03, WHITE);
      for (const h of s.handoffs)
        wire(h.message.from_agent, h.message.to_agent, h.rejected ? 0.4 : 0.09, h.rejected ? RED : WHITE);

      let busy = false;
      for (const { id } of AGENTS) {
        const g = GLYPHS[id];
        const b = boxes[id];
        const phase = s.agents[id]?.phase ?? "idle";
        const active = ACTIVE_PHASES.includes(phase);
        const bad = phase === "rejected" || phase === "failed";
        if (active) busy = true;
        const t = active && !still ? now % 60 : g.still;
        const on = bad ? CROSS : g.on;
        const value = active || bad ? 1 : phase === "idle" ? 0.24 : phase === "waiting" ? 0.45 : 0.85;
        const ink = bad ? RED : active ? YELLOW : WHITE;
        for (let y = 0; y < g.h; y++)
          for (let x = 0; x < g.w; x++)
            if (on(x, y, t)) lay((b.y + y) * cols + b.x + x, value, ink);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(rest, 0, 0);
      ctx.scale(dpr, dpr);
      for (let c = 0; c < n; c++) {
        const warm = heat[c] > base[c];
        const v = warm ? heat[c] : base[c];
        if (v === 0) continue;
        ctx.globalAlpha = Math.min(1, 0.1 + v);
        ctx.fillStyle = INK[warm ? heatInk[c] : baseInk[c]];
        ctx.beginPath();
        ctx.arc(((c % cols) + 0.5) * PITCH, (Math.floor(c / cols) + 0.5) * PITCH, 1.8 + v * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (hot || packets.current.length || waves.current.length || (busy && moving && !still)) wake.current();
    };

    wake.current = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    wake.current();
    return () => {
      cancelAnimationFrame(frame);
      wake.current = () => {};
    };
  }, [cols]);

  const boxes = layout(cols);
  const latest: Handoff | undefined = state.handoffs[state.handoffs.length - 1];

  return (
    <div className="on-ink bg-ink text-panel">
      <div ref={boxRef} className="overflow-x-auto">
        <div className="relative mx-auto" style={{ width: cols * PITCH, height: H }}>
          <canvas ref={canvasRef} aria-hidden className="block size-full" />
          {AGENTS.map((a) => {
            const b = boxes[a.id];
            const phase = state.agents[a.id]?.phase ?? "idle";
            const active = ACTIVE_PHASES.includes(phase);
            const bad = phase === "rejected" || phase === "failed";
            return (
              <button
                key={a.id}
                type="button"
                title={a.job}
                aria-pressed={selected === a.id}
                onClick={() => onSelect(selected === a.id ? null : a.id)}
                className="group absolute flex flex-col items-center justify-end rounded-[3px]"
                style={{
                  left: (b.x + b.w / 2) * PITCH - 76,
                  top: (b.y - 1) * PITCH,
                  width: 152,
                  height: (b.h + 2) * PITCH + 34,
                }}
              >
                <span
                  className={`bg-ink px-1.5 leading-[17px] font-semibold whitespace-nowrap group-hover:underline ${
                    active ? "text-signal" : selected === a.id ? "underline underline-offset-4" : ""
                  }`}
                >
                  {a.name}
                </span>
                <span
                  className={`narrow bg-ink px-1.5 text-[13px] leading-[17px] ${
                    bad ? "font-bold text-[#ff7566]" : active ? "text-signal" : "text-panel/65"
                  }`}
                >
                  {PHASE_LABEL[phase]}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="flex min-h-11 flex-wrap items-center gap-x-3 border-t border-panel/15 px-4 py-2">
        {latest ? (
          <>
            <span className="text-panel/70">
              {AGENT_BY_ID[latest.message.from_agent].name} to {AGENT_BY_ID[latest.message.to_agent].name}
            </span>
            <span className={`min-w-0 flex-1 truncate font-medium ${latest.rejected ? "text-[#ff7566]" : ""}`}>
              {latest.message.summary}
            </span>
          </>
        ) : (
          <span className="text-panel/70">Start a run to watch the agents pass work to each other.</span>
        )}
      </p>
    </div>
  );
}
