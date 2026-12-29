"""Central Bank of Sri Lanka (CBSL) macro fetcher with deterministic fixture fallback."""

from __future__ import annotations

import json
from pathlib import Path

import httpx

from cse_desk.models.financial import MacroSnapshot

FIXTURES_DIR = Path(__file__).parent / "fixtures"


class CBSLClient:
    """Loads CBSL monetary indicators, LKR/USD spot, CCPI inflation, and SLTDA tourism."""

    def __init__(self, timeout_sec: float = 4.0) -> None:
        self._timeout = timeout_sec

    def load_fixture(self) -> MacroSnapshot:
        raw = json.loads((FIXTURES_DIR / "macro_cbsl.json").read_text(encoding="utf-8"))
        return MacroSnapshot(**raw)

    async def fetch_macro(self, mode: str = "hybrid") -> MacroSnapshot:
        base = self.load_fixture()
        if mode == "fixture":
            return base

        # Best-effort live LKR/USD spot check via public FX JSON feed (no keys required)
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.get("https://open.er-api.com/v6/latest/USD")
                if resp.status_code == 200:
                    data = resp.json()
                    lkr_rate = data.get("rates", {}).get("LKR")
                    if isinstance(lkr_rate, (int, float)) and 150.0 < float(lkr_rate) < 600.0:
                        return base.model_copy(
                            update={
                                "lkr_usd": round(float(lkr_rate), 2),
                                "source": f"{base.source} + Live USD/LKR spot",
                            }
                        )
        except Exception:
            pass
        return base
