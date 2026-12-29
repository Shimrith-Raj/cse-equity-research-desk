"use client";

import { connectAccount, disconnectAccount, updateRouting } from "@/lib/api";
import type { AuthStatusResponse, ProviderId } from "@/lib/types";
import { CheckCircle2, KeyRound, Loader2, LogOut, Sparkles, Terminal, X } from "lucide-react";
import { useState } from "react";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  auth: AuthStatusResponse | null;
  onAuthChange: (next: AuthStatusResponse) => void;
}

export function AuthModal({ open, onClose, auth, onAuthChange }: AuthModalProps) {
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open || !auth) return null;

  async function handleConnect(provider: ProviderId) {
    setBusy(provider);
    setError(null);
    try {
      const next = await connectAccount(provider, keyInputs[provider] || "");
      onAuthChange(next);
      setKeyInputs((prev) => ({ ...prev, [provider]: "" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect(provider: ProviderId) {
    setBusy(provider);
    setError(null);
    try {
      const next = await disconnectAccount(provider);
      onAuthChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Disconnect failed");
    } finally {
      setBusy(null);
    }
  }

  async function handleRoutingChange(patch: {
    llm_mode?: "demo" | "live";
    hub_model?: string;
    specialist_model?: string;
  }) {
    setBusy("routing");
    setError(null);
    try {
      const next = await updateRouting(patch);
      onAuthChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Routing update failed");
    } finally {
      setBusy(null);
    }
  }

  const allModels = auth.providers.flatMap((p) => p.available_models);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0D1322] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Accounts &amp; Tiered Model Routing
              </h2>
              <p className="text-xs text-slate-400">
                Connect Claude (Anthropic), Antigravity / Google (Gemini), OpenAI, or use Zero-Key Demo Mode.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Routing Controls */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                Hub &amp; Specialist Tier Routing (Token-Efficient)
              </span>
              <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => handleRoutingChange({ llm_mode: "demo" })}
                  className={`rounded-md px-2.5 py-1 transition ${
                    auth.llm_mode === "demo"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Demo ($0)
                </button>
                <button
                  type="button"
                  onClick={() => handleRoutingChange({ llm_mode: "live" })}
                  className={`rounded-md px-2.5 py-1 transition ${
                    auth.llm_mode === "live"
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Live API
                </button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-slate-400">
                  Central Hub Model (Memo Synthesizer)
                </label>
                <select
                  value={auth.hub_model}
                  onChange={(e) => handleRoutingChange({ hub_model: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
                >
                  {allModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-slate-400">
                  Specialist Tier (News, Audit, Risk)
                </label>
                <select
                  value={auth.specialist_model}
                  onChange={(e) => handleRoutingChange({ specialist_model: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 font-mono text-xs text-slate-100 outline-none focus:border-cyan-400"
                >
                  {allModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Provider Cards */}
          <div className="grid gap-3 sm:grid-cols-2">
            {auth.providers.map((p) => (
              <div
                key={p.provider}
                className={`rounded-xl border p-4 transition ${
                  p.active_role !== "none"
                    ? "border-cyan-500/50 bg-cyan-500/5"
                    : "border-slate-800 bg-slate-900/50"
                }`}
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-100">{p.display_name}</h3>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{p.account_label}</p>
                  </div>
                  {p.connected ? (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      {p.active_role === "both"
                        ? "HUB+SPEC"
                        : p.active_role !== "none"
                          ? p.active_role.toUpperCase()
                          : "READY"}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                      OFFLINE
                    </span>
                  )}
                </div>

                {p.cli_detected && p.provider !== "demo" && (
                  <div className="mb-2.5 flex items-center gap-1.5 rounded-md border border-slate-700/70 bg-slate-950/80 px-2 py-1 font-mono text-[10px] text-cyan-300">
                    <Terminal className="h-3 w-3" />
                    Local CLI `{p.cli_name}` detected on PATH
                  </div>
                )}

                {p.provider !== "demo" ? (
                  <div className="space-y-2">
                    <input
                      type="password"
                      placeholder={
                        p.provider === "claude"
                          ? "sk-ant-..."
                          : p.provider === "antigravity"
                            ? "AIza... (GEMINI_API_KEY)"
                            : "sk-..."
                      }
                      value={keyInputs[p.provider] || ""}
                      onChange={(e) =>
                        setKeyInputs((prev) => ({ ...prev, [p.provider]: e.target.value }))
                      }
                      className="h-8 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 font-mono text-[11px] text-slate-100 outline-none focus:border-cyan-400"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy === p.provider || !(keyInputs[p.provider] || "").trim()}
                        onClick={() => handleConnect(p.provider)}
                        className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"
                      >
                        {busy === p.provider && <Loader2 className="h-3 w-3 animate-spin" />}
                        Connect &amp; Activate
                      </button>
                      {p.connected && (
                        <button
                          type="button"
                          onClick={() => handleDisconnect(p.provider)}
                          className="flex h-8 items-center justify-center rounded-lg border border-slate-700 px-2.5 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-300"
                          title="Disconnect"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConnect("demo")}
                    className="mt-1 flex h-8 w-full items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                  >
                    Use Zero-Key Demo Mode
                  </button>
                )}
              </div>
            ))}
          </div>

          <p className="text-[11px] text-slate-500">
            Keys are stored only in your local backend process and ignored{" "}
            <code className="font-mono text-slate-400">.cse_desk_session.json</code> file. Never
            committed to Git.
          </p>
        </div>
      </div>
    </div>
  );
}
