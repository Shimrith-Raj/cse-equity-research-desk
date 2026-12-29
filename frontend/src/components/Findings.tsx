import type { DiscrepancyFlag, RunResult } from "@/lib/types";

const VERDICT: Record<DiscrepancyFlag["verdict"], { label: string; tone: string }> = {
  aligned: { label: "Matches the numbers", tone: "border-ink" },
  spin: { label: "Stretched", tone: "border-signal" },
  contradiction: { label: "Contradicted", tone: "border-fault" },
};

export function QuotesView({ quotes }: { quotes: DiscrepancyFlag[] }) {
  if (quotes.length === 0) return <p className="text-mute">No management quotes were on file for this company.</p>;
  return (
    <ul className="space-y-8">
      {quotes.map((q) => (
        <li key={q.id} className="grid gap-x-10 gap-y-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <figure>
            <blockquote className="max-w-[60ch] text-lg leading-snug text-pretty">&ldquo;{q.quote}&rdquo;</blockquote>
            <figcaption className="mt-2 text-mute">
              {q.speaker}, {q.role}. {q.source_doc}
            </figcaption>
          </figure>
          <div className={`border-t-4 pt-2 ${VERDICT[q.verdict].tone}`}>
            <p className="text-base font-bold">{VERDICT[q.verdict].label}</p>
            <p className="mt-1 max-w-[60ch] leading-relaxed">{q.explanation}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const CLAIM_STATUS = { verified: "Matches", mismatch: "Wrong", uncited: "No source" } as const;

/** Every draft the verifier read, with anything it refused listed first. */
export function FiguresView({ run }: { run: RunResult }) {
  const names = new Map([
    ...run.facts.map((f) => [f.fact_id, `${f.label} (${f.unit})`] as const),
    ...run.metrics.map((m) => [m.metric_id, `${m.name} (${m.unit})`] as const),
  ]);
  const refused = run.verification_history.flatMap((h) =>
    h.claims.filter((c) => c.status !== "verified").map((c) => ({ ...c, draft: h.attempt })),
  );
  const rows = [
    ...refused,
    ...run.verification_report.claims
      .filter((c) => c.status === "verified")
      .map((c) => ({ ...c, draft: run.verification_report.attempt })),
  ];

  return (
    <div className="max-w-4xl overflow-x-auto">
      <table className="w-full min-w-[560px] text-right">
        <thead className="text-mute">
          <tr>
            <th className="py-2 pl-3 text-left font-medium">Figure</th>
            <th className="pl-4 font-medium">Memo said</th>
            <th className="pl-4 font-medium">Records say</th>
            <th className="pl-4 font-medium">Draft</th>
            <th className="px-3 text-left font-medium">Check</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c, i) => (
            <tr key={i} className={`border-t border-rule ${c.status === "verified" ? "" : "bg-fault font-semibold text-white"}`}>
              <td className="py-1.5 pl-3 text-left">{(c.cited_id && names.get(c.cited_id)) || c.cited_id || c.raw_text}</td>
              <td className="pl-4">{c.parsed_value ?? "?"}</td>
              <td className="pl-4">{c.expected_value ?? "?"}</td>
              <td className="pl-4">{c.draft}</td>
              <td className="px-3 text-left">{CLAIM_STATUS[c.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
