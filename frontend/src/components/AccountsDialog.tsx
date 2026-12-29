"use client";

import {
  connectAccount,
  disconnectAccount,
  updateRouting,
  verifyCliSession,
} from "@/lib/api";
import type { AuthStatusResponse, ProviderId } from "@/lib/types";
import { useEffect, useRef, useState } from "react";

interface AccountsDialogProps {
  open: boolean;
  onClose: () => void;
  auth: AuthStatusResponse;
  onAuthChange: (next: AuthStatusResponse) => void;
}

const KEY_HINT: Partial<Record<ProviderId, string>> = {
  claude: "sk-ant-...",
  antigravity: "AIza...",
  openai: "sk-...",
};

const CLI_LABEL: Record<string, string> = {
  claude: "Use Claude subscription",
  agy: "Use Antigravity (agy)",
  gemini: "Use Gemini (gemini)",
};

const field = "h-10 w-full rounded-[3px] border border-mute bg-white px-3";

export function AccountsDialog({ open, onClose, auth, onAuthChange }: AccountsDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [keys, setKeys] = useState<Partial<Record<ProviderId, string>>>({});
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (open && !el?.open) el?.showModal();
    if (!open && el?.open) el.close();
  }, [open]);

  async function apply(change: () => Promise<AuthStatusResponse>) {
    setBusy(true);
    setError(null);
    try {
      onAuthChange(await change());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "The change didn't save. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function runCheck(provider: ProviderId, cliBinary?: string) {
    setVerifying(provider);
    setError(null);
    try {
      const res = await verifyCliSession(provider, cliBinary);
      setChecks((prev) => ({
        ...prev,
        [provider]: { ok: res.ok, text: res.message },
      }));
    } catch (err) {
      setChecks((prev) => ({
        ...prev,
        [provider]: {
          ok: false,
          text: err instanceof Error ? err.message : "Couldn't reach the CLI.",
        },
      }));
    } finally {
      setVerifying(null);
    }
  }

  const models = [...new Set(auth.providers.flatMap((p) => p.available_models))];
  const providers = auth.providers.filter((p) => p.provider !== "demo");

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="accounts-title"
      className="m-auto max-h-[88dvh] w-[min(640px,calc(100vw-32px))] overflow-y-auto rounded-[3px] bg-panel text-ink"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="accounts-title" className="text-xl font-bold">
            Models and accounts
          </h2>
          <button type="button" onClick={onClose} className="-m-2 p-2 underline underline-offset-4">
            Close
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 bg-fault px-3 py-2 text-white">
            {error}
          </p>
        )}

        <fieldset disabled={busy} className="mt-5">
          <legend className="font-bold">Who writes the words</legend>
          {(
            [
              [
                "demo",
                "Demo",
                "Built-in text, free. The code, forecast and number checks are still real.",
              ],
              [
                "live",
                "Live",
                "Your Claude / Antigravity subscription CLI or connected API keys.",
              ],
            ] as const
          ).map(([mode, label, note]) => (
            <label key={mode} className="mt-2 flex cursor-pointer gap-3">
              <input
                type="radio"
                name="mode"
                checked={auth.llm_mode === mode}
                onChange={() => apply(() => updateRouting({ llm_mode: mode }))}
                className="mt-0.5 size-4 accent-ink"
              />
              <span>
                <span className="font-semibold">{label}</span>
                <span className="block text-mute">{note}</span>
              </span>
            </label>
          ))}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {(
              [
                ["hub_model", "Memo writer"],
                ["specialist_model", "News, quotes and risk"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <span className="mb-1 block font-semibold">{label}</span>
                <select
                  value={auth[key]}
                  onChange={(e) => apply(() => updateRouting({ [key]: e.target.value }))}
                  className={field}
                >
                  {!models.includes(auth[key]) && <option>{auth[key]}</option>}
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>

        <h3 className="mt-7 font-bold">Accounts</h3>
        <ul>
          {providers.map((p) => {
            const check = checks[p.provider];
            const hasCli = p.available_cli_binaries.length > 0;
            return (
              <li key={p.provider} className="mt-2 border-t border-rule pt-3 pb-2">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-semibold">{p.display_name}</span>
                  {p.connected ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setChecks((prev) => {
                          const copy = { ...prev };
                          delete copy[p.provider];
                          return copy;
                        });
                        void apply(() => disconnectAccount(p.provider));
                      }}
                      className="underline underline-offset-4 hover:text-fault"
                    >
                      Disconnect
                    </button>
                  ) : null}
                </div>
                <p className="text-mute">
                  {p.connected ? `Connected: ${p.account_label}` : p.account_label}
                </p>

                {hasCli && (
                  <div className="mt-3 space-y-2 border-l-2 border-ink pl-3">
                    <p className="text-[13px] font-semibold">Subscription login (local CLI)</p>
                    <div className="flex flex-wrap gap-2">
                      {p.available_cli_binaries.map((bin) => {
                        const active =
                          p.connected && p.auth_method === "cli_session" && p.cli_binary === bin;
                        return (
                          <button
                            key={bin}
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void apply(() =>
                                connectAccount({
                                  provider: p.provider,
                                  auth_method: "cli_session",
                                  cli_binary: bin,
                                })
                              )
                            }
                            className={`rounded-[3px] px-3 py-1.5 font-semibold active:translate-y-px disabled:opacity-50 ${
                              active
                                ? "bg-forecast text-white"
                                : "bg-ink text-panel hover:bg-forecast"
                            }`}
                          >
                            {active ? `Active: ${bin}` : CLI_LABEL[bin] || `Use ${bin}`}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        disabled={busy || verifying === p.provider}
                        onClick={() => void runCheck(p.provider, p.cli_binary || undefined)}
                        className="rounded-[3px] border border-mute bg-white px-3 py-1.5 font-semibold text-ink hover:border-ink disabled:opacity-50"
                      >
                        {verifying === p.provider ? "Testing..." : "Test login"}
                      </button>
                    </div>
                    {check && (
                      <p
                        className={`text-[13px] ${
                          check.ok ? "font-semibold text-ink" : "text-fault"
                        }`}
                      >
                        {check.text}
                      </p>
                    )}
                  </div>
                )}

                <form
                  className="mt-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const key = keys[p.provider]?.trim();
                    if (
                      key &&
                      (await apply(() =>
                        connectAccount({
                          provider: p.provider,
                          auth_method: "api_key",
                          api_key: key,
                        })
                      ))
                    ) {
                      setKeys((k) => ({ ...k, [p.provider]: "" }));
                    }
                  }}
                >
                  <label htmlFor={`key-${p.provider}`} className="block text-[13px] text-mute">
                    {hasCli ? "Or use an API key instead" : "API key"}
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      id={`key-${p.provider}`}
                      type="password"
                      autoComplete="off"
                      placeholder={KEY_HINT[p.provider]}
                      value={keys[p.provider] ?? ""}
                      onChange={(e) => setKeys((k) => ({ ...k, [p.provider]: e.target.value }))}
                      className={field}
                    />
                    <button
                      type="submit"
                      disabled={busy || !keys[p.provider]?.trim()}
                      className="shrink-0 rounded-[3px] bg-ink px-4 font-semibold text-panel hover:bg-forecast active:translate-y-px disabled:bg-rule disabled:text-mute"
                    >
                      {p.connected && p.auth_method === "api_key" ? "Replace key" : "Connect key"}
                    </button>
                  </div>
                </form>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-mute">
          Subscription mode calls your official local{" "}
          <code className="font-mono">claude</code>, <code className="font-mono">agy</code>, or{" "}
          <code className="font-mono">gemini</code> CLI directly — no credential files are read. API
          keys stay in a session file that git ignores.
        </p>
      </div>
    </dialog>
  );
}
