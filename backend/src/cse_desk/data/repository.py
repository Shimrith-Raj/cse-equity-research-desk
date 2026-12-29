"""Unified DataRepository supporting fixture, hybrid, and live CSE ingestion modes."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from cse_desk.data.cbsl_client import CBSLClient
from cse_desk.data.cse_client import CSEClient
from cse_desk.models.financial import CompanyDataset, MacroSnapshot, PricePoint

FIXTURES_DIR = Path(__file__).parent / "fixtures"

TICKER_FILES: dict[str, str] = {
    "JKH.N0000": "jkh.json",
    "SAMP.N0000": "samp.json",
    "DIAL.N0000": "dial.json",
    "LOLC.N0000": "lolc.json",
    "HAYL.N0000": "hayl.json",
}


class DataRepository:
    """Provides curated CSE blue-chip datasets with optional live cse.lk enrichment."""

    def __init__(self) -> None:
        self._cse = CSEClient()
        self._cbsl = CBSLClient()

    def list_companies(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for ticker, filename in TICKER_FILES.items():
            raw = json.loads((FIXTURES_DIR / filename).read_text(encoding="utf-8"))
            profile = raw["profile"]
            prev = profile["previous_close_lkr"]
            price = profile["share_price_lkr"]
            chg_pct = round(((price - prev) / prev) * 100.0, 2) if prev else 0.0
            items.append(
                {
                    "ticker": ticker,
                    "name": profile["name"],
                    "sector": profile["sector"],
                    "sub_sector": profile["sub_sector"],
                    "share_price_lkr": price,
                    "change_pct": chg_pct,
                    "market_cap_lkr_bn": profile["market_cap_lkr_bn"],
                    "beta_vs_aspi": profile["beta_vs_aspi"],
                    "avg_daily_turnover_lkr_m": profile["avg_daily_turnover_lkr_m"],
                }
            )
        return items

    def normalize_ticker(self, ticker: str) -> str:
        t = ticker.strip().upper()
        if t in TICKER_FILES:
            return t
        if f"{t}.N0000" in TICKER_FILES:
            return f"{t}.N0000"
        raise ValueError(
            f"Unsupported ticker '{ticker}'. Available tickers: {', '.join(TICKER_FILES.keys())}"
        )

    def load_fixture_dataset(self, ticker: str) -> CompanyDataset:
        canonical = self.normalize_ticker(ticker)
        raw = json.loads((FIXTURES_DIR / TICKER_FILES[canonical]).read_text(encoding="utf-8"))
        return CompanyDataset(**raw)

    async def get_macro(self, data_mode: str = "hybrid") -> MacroSnapshot:
        return await self._cbsl.fetch_macro(mode=data_mode)

    async def get_company_dataset(self, ticker: str, data_mode: str = "hybrid") -> CompanyDataset:
        canonical = self.normalize_ticker(ticker)
        dataset = self.load_fixture_dataset(canonical)
        dataset.data_source_mode = data_mode

        if data_mode == "fixture":
            return dataset

        # Hybrid / live enrichment from unofficial cse.lk API
        summary = await self._cse.fetch_company_summary(canonical)
        if summary:
            sym_info = summary.get("reqSymbolInfo") or {}
            last_price = sym_info.get("lastTradedPrice") or sym_info.get("closingPrice")
            prev_close = sym_info.get("previousClose")
            updates: dict[str, Any] = {}
            if isinstance(last_price, (int, float)) and float(last_price) > 0:
                updated_profile = dataset.profile.model_copy(
                    update={
                        "share_price_lkr": round(float(last_price), 2),
                        "previous_close_lkr": round(float(prev_close), 2)
                        if isinstance(prev_close, (int, float)) and float(prev_close) > 0
                        else dataset.profile.previous_close_lkr,
                        "market_cap_lkr_bn": round(
                            (float(last_price) * dataset.profile.shares_outstanding_m) / 1000.0, 2
                        ),
                    }
                )
                updates["profile"] = updated_profile
                updates["live_quote_enriched"] = True

            # Enrich historical trading graph when stockId is present
            stock_id = sym_info.get("id")
            if isinstance(stock_id, int) and stock_id > 0:
                raw_chart = await self._cse.fetch_chart_history(stock_id)
                if raw_chart:
                    points: list[PricePoint] = []
                    for row in raw_chart[-90:]:
                        if not isinstance(row, dict):
                            continue
                        price_val = row.get("p") or row.get("price") or row.get("close")
                        ts_val = row.get("d") or row.get("t") or row.get("date")
                        vol_val = row.get("q") or row.get("volume") or 0
                        if isinstance(price_val, (int, float)) and float(price_val) > 0:
                            if isinstance(ts_val, (int, float)):
                                ts_sec = ts_val / 1000.0 if ts_val > 1e11 else float(ts_val)
                                date_str = datetime.fromtimestamp(ts_sec, tz=UTC).strftime(
                                    "%Y-%m-%d"
                                )
                            elif isinstance(ts_val, str) and ts_val.strip():
                                date_str = ts_val.strip()[:10]
                            else:
                                continue
                            points.append(
                                PricePoint(
                                    date=date_str,
                                    close=round(float(price_val), 2),
                                    volume=int(vol_val) if isinstance(vol_val, (int, float)) else 0,
                                )
                            )
                    if len(points) >= 20:
                        updates["price_history"] = points
                        updates["live_quote_enriched"] = True

            if updates:
                dataset = dataset.model_copy(update=updates)

        return dataset


data_repository = DataRepository()
