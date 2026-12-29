"use client";

import { signed } from "@/lib/format";
import type { AuthStatusResponse, CompanySummary, MacroSnapshot } from "@/lib/types";

interface TopBarProps {
  companies: CompanySummary[];
  /** Price the last run fetched. The company list itself is a saved snapshot. */
  livePrice: { ticker: string; price: number } | null;
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  offline: boolean;
  onChangeOffline: (offline: boolean) => void;
  plantError: boolean;
  onChangePlantError: (plant: boolean) => void;
  isRunning: boolean;
  onRun: () => void;
  auth: AuthStatusResponse | null;
  onOpenAccounts: () => void;
}

function Check({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label title={hint} className="flex cursor-pointer items-center gap-2 py-2 whitespace-nowrap">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-signal"
      />
      {label}
    </label>
  );
}

export function TopBar(props: TopBarProps) {
  const { companies, livePrice, selectedTicker, isRunning, auth } = props;
  const symbol = selectedTicker.split(".")[0];

  return (
    <header className="on-ink bg-ink text-panel">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 lg:px-6">
        <h1 className="wide mr-auto text-base font-bold tracking-tight">CSE Research Desk</h1>
        <Check
          label="Offline data"
          hint="Use the saved snapshot instead of asking the exchange for today's price"
          checked={props.offline}
          disabled={isRunning}
          onChange={props.onChangeOffline}
        />
        <Check
          label="Plant a wrong number"
          hint="Puts a false figure in the first draft so you can watch the Math Verifier catch it"
          checked={props.plantError}
          disabled={isRunning}
          onChange={props.onChangePlantError}
        />
        <button
          type="button"
          onClick={props.onOpenAccounts}
          disabled={!auth}
          className="py-2 underline decoration-panel/40 underline-offset-4 hover:decoration-panel disabled:opacity-50"
        >
          {auth?.llm_mode === "live"
            ? auth.hub_model.startsWith("claude-cli/")
              ? "Models: Claude sub"
              : auth.hub_model.startsWith("agy-cli/")
                ? "Models: Antigravity sub"
                : auth.hub_model.startsWith("gemini-cli/")
                  ? "Models: Gemini sub"
                  : "Models: live"
            : "Models: demo"}
        </button>
        <button
          type="button"
          onClick={props.onRun}
          disabled={isRunning || companies.length === 0}
          className="min-w-36 rounded-[3px] bg-signal px-5 py-2 font-bold text-ink hover:bg-white active:translate-y-px disabled:bg-mute disabled:text-panel"
        >
          {isRunning ? `Researching ${symbol}` : `Research ${symbol}`}
        </button>
      </div>

      <div
        role="radiogroup"
        aria-label="Company"
        className="flex overflow-x-auto border-t border-panel/15 px-2 lg:px-4"
      >
        {companies.map((c) => {
          const on = c.ticker === selectedTicker;
          const live = livePrice?.ticker === c.ticker ? livePrice.price : null;
          return (
            <label
              key={c.ticker}
              className={`relative min-w-44 flex-1 cursor-pointer border-b-4 px-2 pt-2 pb-1.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-signal ${
                on ? "border-signal" : "border-transparent hover:border-panel/30"
              }`}
            >
              <input
                type="radio"
                name="company"
                value={c.ticker}
                checked={on}
                disabled={isRunning}
                onChange={() => props.onSelectTicker(c.ticker)}
                className="sr-only"
              />
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-bold">{c.ticker.split(".")[0]}</span>
                <span title={live === null ? "Saved price. A run fetches the latest." : "Fetched in the last run"}>
                  {(live ?? c.share_price_lkr).toFixed(2)}{" "}
                  <span className="text-panel/70">
                    {live === null ? `${signed(c.change_pct)}%` : "latest"}
                  </span>
                </span>
              </span>
              <span className="narrow block truncate text-[13px] text-panel/70">{c.name}</span>
            </label>
          );
        })}
      </div>
    </header>
  );
}

export function MacroRow({ macro }: { macro: MacroSnapshot | null }) {
  if (!macro) return null;
  const items: Array<[string, string, string?]> = [
    ["ASPI", macro.aspi_index.toLocaleString("en-US"), `${signed(macro.aspi_ytd_pct)}% this year`],
    ["S&P SL20", macro.sp_sl20_index.toLocaleString("en-US")],
    ["Rupees per dollar", macro.lkr_usd.toFixed(2), `${signed(macro.lkr_usd_yoy_pct)}% in a year`],
    ["Policy rate", `${macro.cbsl_opr_pct.toFixed(2)}%`],
    ["Prime lending", `${macro.awplr_pct.toFixed(2)}%`],
    ["1-year T-bill", `${macro.tbill_1y_pct.toFixed(2)}%`],
    ["Inflation", `${macro.ccpi_inflation_yoy_pct.toFixed(1)}%`],
    [
      "Tourists a month",
      macro.sltda_monthly_arrivals.toLocaleString("en-US"),
      `${signed(macro.sltda_arrivals_yoy_pct)}% in a year`,
    ],
  ];
  return (
    <dl
      title={`${macro.source}, ${macro.as_of}`}
      className="narrow flex gap-x-7 overflow-x-auto px-4 py-2.5 text-[13px] whitespace-nowrap lg:px-6"
    >
      {items.map(([label, value, note]) => (
        <div key={label} className="flex gap-1.5">
          <dt className="text-mute">{label}</dt>
          <dd className="font-semibold">
            {value} {note && <span className="font-normal text-mute">{note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
