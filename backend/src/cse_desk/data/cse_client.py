"""Async HTTPX client for unofficial Colombo Stock Exchange (cse.lk) API endpoints."""

from __future__ import annotations

import io
from typing import Any

import httpx
from pypdf import PdfReader

CSE_API_BASE = "https://www.cse.lk/api/"


class CSEClient:
    """Thin resilient client wrapping cse.lk public POST endpoints."""

    def __init__(self, timeout_sec: float = 4.0) -> None:
        self._timeout = timeout_sec

    async def fetch_company_summary(self, symbol: str) -> dict[str, Any] | None:
        """Fetch live quote summary via POST https://www.cse.lk/api/companyInfoSummery."""
        headers = {
            "User-Agent": "cse-equity-research-desk/0.1 (open-source research tool)",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{CSE_API_BASE}companyInfoSummery",
                    data={"symbol": symbol.upper()},
                    headers=headers,
                )
                if resp.status_code != 200:
                    return None
                payload = resp.json()
                if isinstance(payload, dict) and payload.get("reqSymbolInfo"):
                    return payload
                return None
        except Exception:
            return None

    async def fetch_chart_history(self, stock_id: int, period: str = "2") -> list[dict[str, Any]] | None:
        """Fetch historical trading graph points via POST https://www.cse.lk/api/companyChartDataByStock."""
        headers = {
            "User-Agent": "cse-equity-research-desk/0.1 (open-source research tool)",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
        }
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    f"{CSE_API_BASE}companyChartDataByStock",
                    data={"stockId": str(stock_id), "period": period},
                    headers=headers,
                )
                if resp.status_code != 200:
                    return None
                payload = resp.json()
                chart_data = payload.get("chartData") if isinstance(payload, dict) else None
                if isinstance(chart_data, list) and len(chart_data) >= 20:
                    return chart_data
                return None
        except Exception:
            return None

    async def fetch_market_summary(self) -> dict[str, Any] | None:
        """Fetch headline CSE market summary."""
        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(f"{CSE_API_BASE}marketSummery")
                if resp.status_code != 200:
                    return None
                data = resp.json()
                return data if isinstance(data, dict) else None
        except Exception:
            return None

    @staticmethod
    def extract_pdf_text(pdf_bytes: bytes, max_pages: int = 8) -> str:
        """Extract plain text from quarterly interim financial PDF bytes."""
        reader = PdfReader(io.BytesIO(pdf_bytes))
        chunks: list[str] = []
        for page in reader.pages[:max_pages]:
            text = page.extract_text() or ""
            if text.strip():
                chunks.append(text.strip())
        return "\n\n".join(chunks)
