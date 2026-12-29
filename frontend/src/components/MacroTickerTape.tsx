"use client";

import type { MacroSnapshot } from "@/lib/types";
import { Activity, Globe, Percent, Plane, TrendingUp } from "lucide-react";

interface MacroTickerTapeProps {
  macro: MacroSnapshot | null;
}

export function MacroTickerTape({ macro }: MacroTickerTapeProps) {
  if (!macro) {
    return (
      <div className="flex h-9 items-center border-b border-slate-800/80 bg-[#05080F] px-4 text-xs text-slate-500">
        Loading CBSL &amp; SLTDA macro telemetry...
      </div>
    );
  }

  const items = [
    {
      label: "CBSL OPR",
      value: `${macro.cbsl_opr_pct.toFixed(2)}%`,
      icon: Percent,
      accent: "text-cyan-400",
    },
    {
      label: "AWPLR",
      value: `${macro.awplr_pct.toFixed(2)}%`,
      icon: Percent,
      accent: "text-sky-400",
    },
    {
      label: "1Y T-BILL",
      value: `${macro.tbill_1y_pct.toFixed(2)}%`,
      icon: Activity,
      accent: "text-emerald-400",
    },
    {
      label: "LKR / USD",
      value: `${macro.lkr_usd.toFixed(2)}`,
      sub: `${macro.lkr_usd_yoy_pct > 0 ? "+" : ""}${macro.lkr_usd_yoy_pct.toFixed(1)}% YoY`,
      icon: Globe,
      accent: "text-amber-300",
    },
    {
      label: "CCPI INFL.",
      value: `${macro.ccpi_inflation_yoy_pct.toFixed(1)}%`,
      icon: Activity,
      accent: "text-slate-200",
    },
    {
      label: "TOURISM",
      value: `${macro.sltda_monthly_arrivals.toLocaleString()}`,
      sub: `+${macro.sltda_arrivals_yoy_pct.toFixed(1)}% YoY`,
      icon: Plane,
      accent: "text-emerald-400",
    },
    {
      label: "ASPI",
      value: `${macro.aspi_index.toLocaleString("en-US", { maximumFractionDigits: 1 })}`,
      sub: `+${macro.aspi_ytd_pct.toFixed(1)}% YTD`,
      icon: TrendingUp,
      accent: "text-emerald-400",
    },
    {
      label: "S&P SL20",
      value: `${macro.sp_sl20_index.toLocaleString("en-US", { maximumFractionDigits: 1 })}`,
      icon: TrendingUp,
      accent: "text-cyan-300",
    },
  ];

  return (
    <div className="flex items-center justify-between gap-4 overflow-x-auto border-b border-slate-800/80 bg-[#05080F] px-4 py-2 text-[11px] tracking-wide">
      <div className="flex items-center gap-5 whitespace-nowrap">
        <span className="flex items-center gap-1.5 font-mono font-semibold text-cyan-400">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
          LK MACRO
        </span>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="flex items-center gap-1.5 font-mono">
              <Icon className="h-3 w-3 text-slate-500" />
              <span className="text-slate-400">{item.label}</span>
              <span className={`tabular-nums font-semibold ${item.accent}`}>{item.value}</span>
              {item.sub && <span className="text-[10px] text-slate-500">({item.sub})</span>}
            </div>
          );
        })}
      </div>
      <div className="hidden shrink-0 font-mono text-[10px] text-slate-500 xl:block">
        AS OF {macro.as_of}
      </div>
    </div>
  );
}
