"use client";

import { AccountsDialog } from "@/components/AccountsDialog";
import { HandoffLog } from "@/components/HandoffLog";
import { Results } from "@/components/Results";
import { RunBoard } from "@/components/RunBoard";
import { MacroRow, TopBar } from "@/components/TopBar";
import {
  API_BASE,
  fetchAuthStatus,
  fetchCompanies,
  fetchMacro,
  startResearchRun,
  subscribeToRunStream,
} from "@/lib/api";
import { deriveRun, isStep, stepTimes } from "@/lib/run-state";
import type {
  AgentId,
  AuthStatusResponse,
  CompanySummary,
  MacroSnapshot,
  PipelineEvent,
  RunResult,
} from "@/lib/types";
import { useEffect, useMemo, useRef, useState } from "react";

/** Shortest time a step stays up. Demo runs finish in a second or so, too fast to follow. */
const STEP_MS = 170;
/** Steps that end a stretch of work hold longer, so you can see who was busy. */
const WORK_MS = 600;

/** Number of raw events to include so that `step` board steps are visible. */
function cursorForStep(events: PipelineEvent[], step: number): number {
  let seen = 0;
  for (let i = 0; i < events.length; i++) {
    if (isStep(events[i]) && ++seen > step) return i;
  }
  return events.length;
}

export default function HomePage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [macro, setMacro] = useState<MacroSnapshot | null>(null);
  const [auth, setAuth] = useState<AuthStatusResponse | null>(null);
  const [accountsOpen, setAccountsOpen] = useState(false);

  const [ticker, setTicker] = useState("JKH.N0000");
  const [offline, setOffline] = useState(false);
  const [plantError, setPlantError] = useState(false);
  const [selected, setSelected] = useState<AgentId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [streaming, setStreaming] = useState(false);
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const source = useRef<EventSource | null>(null);

  useEffect(() => {
    Promise.all([fetchCompanies(), fetchMacro("hybrid"), fetchAuthStatus()])
      .then(([c, m, a]) => {
        setCompanies(c);
        setMacro(m);
        setAuth(a);
      })
      .catch(() => {
        setError(`The research server at ${API_BASE} isn't answering. Start it, then reload this page.`);
      });
    return () => source.current?.close();
  }, []);

  const times = useMemo(() => stepTimes(events), [events]);
  const state = useMemo(() => deriveRun(events, cursorForStep(events, shown)), [events, shown]);
  const result = useMemo(() => {
    const done = events.find((e) => e.event_type === "run_completed");
    return done ? (done.payload as unknown as RunResult) : null;
  }, [events]);

  const behind = shown < times.length;
  const next = useMemo(() => events.filter(isStep), [events])[shown];
  const endsWork = next?.event_type === "sandbox_result" || next?.latency_ms != null;
  useEffect(() => {
    if (!playing || !behind) return;
    const id = setTimeout(() => setShown((s) => s + 1), endsWork ? WORK_MS : STEP_MS);
    return () => clearTimeout(id);
  }, [playing, behind, shown, endsWork]);

  const finished = result !== null;
  const replaying = playing && (behind || streaming);
  // The verdict waits for the board on the first pass, then stays put while you replay.
  const [revealed, setRevealed] = useState(false);
  if (finished && !behind && !revealed) setRevealed(true);

  async function handleRun() {
    source.current?.close();
    setStreaming(true);
    setPlaying(true);
    setRevealed(false);
    setError(null);
    setSelected(null);
    setEvents([]);
    setShown(0);

    const fail = (message: string) => {
      setError(message);
      setStreaming(false);
    };

    try {
      const started = await startResearchRun({
        ticker,
        data_mode: offline ? "fixture" : "hybrid",
        inject_error_demo: plantError,
        force_refresh: true,
      });
      source.current = subscribeToRunStream(
        started.run_id,
        (ev) => {
          setEvents((prev) => [...prev, ev]);
          if (ev.event_type === "run_completed") {
            setMacro((ev.payload as unknown as RunResult).macro);
            setStreaming(false);
          } else if (ev.event_type === "run_error") {
            fail(`The run stopped: ${ev.summary || "no reason given"}`);
          }
        },
        () => fail("Lost the connection to the research server partway through. Run it again."),
      );
    } catch (err) {
      fail(err instanceof Error ? err.message : "The run didn't start. Try again.");
    }
  }

  return (
    <>
      <TopBar
        companies={companies}
        livePrice={
          result && revealed && result.data_mode !== "fixture"
            ? { ticker: result.ticker, price: result.memo.current_price_lkr }
            : null
        }
        selectedTicker={ticker}
        onSelectTicker={setTicker}
        offline={offline}
        onChangeOffline={setOffline}
        plantError={plantError}
        onChangePlantError={setPlantError}
        isRunning={streaming || (finished && !revealed)}
        onRun={handleRun}
        auth={auth}
        onOpenAccounts={() => setAccountsOpen(true)}
      />
      <MacroRow macro={macro} />

      <main className="space-y-3 px-3 pb-10 lg:px-4">
        {error && (
          <p role="alert" className="rounded-[3px] bg-fault px-4 py-3 font-medium text-white">
            {error}
          </p>
        )}

        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
          <RunBoard
            state={state}
            times={times}
            shown={shown}
            finished={finished}
            playing={replaying}
            onScrub={(step) => {
              setPlaying(false);
              setRevealed(true);
              setShown(step);
            }}
            onReplay={() => {
              if (!behind) setShown(0);
              setPlaying(true);
            }}
            onPause={() => {
              setPlaying(false);
              setRevealed(true);
            }}
            selected={selected}
            onSelect={setSelected}
          />
          <HandoffLog state={state} selected={selected} onClear={() => setSelected(null)} />
        </div>

        {result && revealed && <Results key={result.run_id} run={result} />}
      </main>

      {auth && (
        <AccountsDialog
          open={accountsOpen}
          onClose={() => setAccountsOpen(false)}
          auth={auth}
          onAuthChange={setAuth}
        />
      )}
    </>
  );
}
