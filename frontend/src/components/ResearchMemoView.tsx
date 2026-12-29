"use client";

import type { RunResult } from "@/lib/types";
import { useMemo } from "react";

interface Source {
  n: number;
  id: string;
  label: string;
  value: string;
  origin: string;
}

const CITATION = /(\s*\[(?:FACT|METRIC)_[A-Z0-9_]+\])/g;

/** Number each cited ID in reading order, the way a printed note would. */
function collectSources(run: RunResult): Map<string, Source> {
  const text = [run.memo.thesis, ...run.memo.sections.map((s) => s.content)].join(" ");
  const facts = new Map(run.facts.map((f) => [f.fact_id, f]));
  const metrics = new Map(run.metrics.map((m) => [m.metric_id, m]));
  const sources = new Map<string, Source>();
  for (const [, id] of text.matchAll(/\[((?:FACT|METRIC)_[A-Z0-9_]+)\]/g)) {
    if (sources.has(id)) continue;
    const fact = facts.get(id);
    const metric = metrics.get(id);
    sources.set(id, {
      n: sources.size + 1,
      id,
      label: fact?.label ?? metric?.name ?? id,
      value: fact ? `${fact.value} ${fact.unit}` : metric ? `${metric.value} ${metric.unit}` : "not found",
      origin: fact ? `${fact.source}, ${fact.period}` : metric ? metric.formula : "No matching record",
    });
  }
  return sources;
}

function Cited({ text, sources }: { text: string; sources: Map<string, Source> }) {
  return text.split(CITATION).map((part, i) => {
    const id = part.match(/\[((?:FACT|METRIC)_[A-Z0-9_]+)\]/)?.[1];
    const source = id ? sources.get(id) : undefined;
    if (!source) return part;
    return (
      <sup key={i} className="ml-px">
        <a
          href={`#source-${source.n}`}
          title={`${source.label}: ${source.value}\n${source.origin}`}
          className="px-0.5 text-[11px] font-semibold text-forecast hover:underline"
        >
          {source.n}
        </a>
      </sup>
    );
  });
}

export function ResearchMemoView({ run }: { run: RunResult }) {
  const sources = useMemo(() => collectSources(run), [run]);
  const { memo } = run;

  return (
    <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <article className="max-w-[68ch]">
        <p className="text-lg leading-relaxed font-medium text-pretty">
          <Cited text={memo.thesis} sources={sources} />
        </p>
        {memo.sections.map((s) => (
          <section key={s.id} className="mt-7">
            <h3 className="text-base font-bold">{s.title}</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed whitespace-pre-line text-pretty">
              <Cited text={s.content} sources={sources} />
            </p>
          </section>
        ))}
        <p className="mt-8 text-mute">Generated research, not financial advice.</p>
      </article>

      <aside aria-label="Sources">
        <h3 className="font-bold">Sources</h3>
        <ol className="mt-2 text-[13px]">
          {[...sources.values()].map((s) => (
            <li
              key={s.id}
              id={`source-${s.n}`}
              className="grid scroll-mt-4 grid-cols-[24px_minmax(0,1fr)] border-t border-rule py-1.5 target:bg-signal"
            >
              <span className="text-forecast">{s.n}</span>
              <span>
                <span className="flex justify-between gap-3">
                  <span className="font-medium">{s.label}</span>
                  <span className="shrink-0 font-semibold">{s.value}</span>
                </span>
                <span className="narrow block text-mute wrap-anywhere">{s.origin}</span>
              </span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
