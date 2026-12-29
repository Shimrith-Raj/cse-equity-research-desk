"use client";

import { AGENT_BY_ID } from "@/lib/agents";
import { duration } from "@/lib/format";
import type { SandboxArtifact } from "@/lib/types";
import { useState } from "react";

function pretty(out: string) {
  try {
    return JSON.stringify(JSON.parse(out), null, 2);
  } catch {
    return out;
  }
}

export function SandboxViewer({ artifacts }: { artifacts: SandboxArtifact[] }) {
  const [index, setIndex] = useState(0);
  const a = artifacts[Math.min(index, artifacts.length - 1)];
  if (!a) return null;

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <div role="group" aria-label="Scripts">
        {artifacts.map((s, i) => (
          <button
            key={`${s.agent_id}-${i}`}
            type="button"
            aria-pressed={s === a}
            onClick={() => setIndex(i)}
            className={`block w-full border-t border-rule px-3 py-2.5 text-left ${
              s === a ? "bg-ink text-panel" : "hover:bg-well"
            }`}
          >
            <span className="block font-bold">{AGENT_BY_ID[s.agent_id].name}</span>
            <span className="block text-[13px]">
              {s.success ? "Ran in" : "Failed after"} {duration(s.duration_ms)}
            </span>
          </button>
        ))}
      </div>

      <div className="min-w-0">
        <h3 className="text-base font-bold">{a.title}</h3>
        <p className="text-mute">
          {a.ast_verified ? "Passed the safety scan before running" : "Blocked by the safety scan"}. Sandbox: {a.backend}.
        </p>
        <div className="mt-3 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <pre tabIndex={0} aria-label="Script" className="max-h-[460px] overflow-auto rounded-[3px] bg-ink p-4 font-code text-[12.5px] leading-relaxed text-panel">
            {a.code}
          </pre>
          <pre tabIndex={0} aria-label="Output" className="max-h-[460px] overflow-auto rounded-[3px] border border-rule bg-white p-4 font-code text-[12.5px] leading-relaxed">
            {a.success ? pretty(a.stdout) : a.stderr || "No output"}
          </pre>
        </div>
      </div>
    </div>
  );
}
