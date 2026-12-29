import type { AgentId } from "./types";

/**
 * Each agent's panel is a small moving picture of its own job, drawn in dots.
 * A glyph answers one question: is dot (x, y) up at time t (seconds)?
 */
export interface Glyph {
  w: number;
  h: number;
  /** Frame shown while the agent is idle or finished. */
  still: number;
  on: (x: number, y: number, t: number) => boolean;
}

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const bitmap = (rows: string[]) => (x: number, y: number) => rows[y]?.[x] === "#";

const QUOTES = bitmap([
  "             ",
  "   ##    ##  ",
  "  ##    ##   ",
  " ##    ##    ",
  " ####  ####  ",
  " ####  ####  ",
  " ####  ####  ",
  "  ##    ##   ",
  "             ",
]);

const CHECK = bitmap([
  "             ",
  "           ##",
  "          ## ",
  "         ##  ",
  " ##     ##   ",
  "  ##   ##    ",
  "   ## ##     ",
  "    ###      ",
  "     #       ",
]);

export const CROSS = bitmap([
  "  ##     ##  ",
  "   ##   ##   ",
  "    ## ##    ",
  "     ###     ",
  "     ###     ",
  "    ## ##    ",
  "   ##   ##   ",
  "  ##     ##  ",
  "             ",
]);

/** Height of simulated path p at column x, fanning out from the left edge. */
const walk = (p: number, x: number, run: number) =>
  Math.round(5 + (1 - p) * x * 0.32 - x * 0.1 + (x > 3 ? (hash(p * 13 + run, x) - 0.5) * 1.5 : 0));

export const GLYPHS: Record<AgentId, Glyph> = {
  // Records streaming in
  data_scout: {
    w: 13, h: 9, still: 0.4,
    on: (x, y, t) => y % 2 === 0 && hash(Math.floor((x + t * (9 + y)) / 3), y) > 0.38,
  },
  // A rate curve
  macro_economist: {
    w: 13, h: 9, still: 0,
    on: (x, y, t) => {
      const v = Math.round(4 + 3 * Math.sin(x * 0.55 + t * 5));
      return y === v || (y > v && (x + y) % 2 === 0);
    },
  },
  // A broadcast
  news_sentiment: {
    w: 13, h: 9, still: 0.2,
    on: (x, y, t) => {
      const d = Math.hypot(x, y - 4);
      return d < 1.5 || (d - t * 7 + 400) % 4 < 1.3;
    },
  },
  // Ratios settling
  quant_analyst: {
    w: 13, h: 9, still: 0.3,
    on: (x, y, t) => x % 3 !== 2 && 8 - y < 2 + 6.5 * Math.abs(Math.sin(t * 4 + Math.floor(x / 3) * 1.9)),
  },
  // A balance
  valuation_modeler: {
    w: 13, h: 9, still: 0,
    on: (x, y, t) => {
      const beam = (at: number) => Math.round(2 + Math.sin(t * 5) * 0.28 * (at - 6));
      if (x === 6) return y >= 1;
      if (y === 8) return x > 3 && x < 9;
      if (y === beam(x) && x > 0 && x < 12) return true;
      const left = beam(2) + 3;
      const right = beam(10) + 3;
      return (Math.abs(x - 2) < 2 && y === left) || (Math.abs(x - 10) < 2 && y === right);
    },
  },
  // Quote marks, checked one at a time
  commentary_auditor: {
    w: 13, h: 9, still: -1,
    on: (x, y, t) => QUOTES(x, y) && (t < 0 || x < 6 === Math.floor(t * 5) % 2 < 1),
  },
  // Price paths fanning out
  trajectory_simulator: {
    w: 13, h: 9, still: 0.99,
    on: (x, y, t) => {
      const run = Math.floor(t);
      if (x > (t - run) * 18) return false;
      for (let p = 0; p < 3; p++) if (walk(p, x, run) === y) return true;
      return false;
    },
  },
  // A warning sign filling up
  risk_advocate: {
    w: 13, h: 9, still: 0,
    on: (x, y, t) => {
      const half = (y * 6) / 8;
      const d = Math.abs(x - 6);
      if (d > half) return false;
      if (d > half - 1 || y === 8) return true;
      return t > 0 && 8 - y < (t * 9) % 10;
    },
  },
  // Lines of a memo being written
  memo_synthesizer: {
    w: 21, h: 15, still: 60,
    on: (x, y, t) => {
      if (y % 2) return false;
      const line = y / 2;
      const len = line === 0 ? 13 : line === 7 ? 9 : 17 + Math.floor(hash(line, 3) * 4);
      const typed = (t >= 60 ? 1e3 : (t * 75) % 190) - line * 21;
      return x < Math.min(len, typed) && (line === 0 || hash(x, line) > 0.13);
    },
  },
  // Tick, swept by a scan line
  math_verifier: {
    w: 13, h: 9, still: -1,
    on: (x, y, t) => CHECK(x, y) || (t >= 0 && x === Math.floor((t * 24) % 13)),
  },
};
