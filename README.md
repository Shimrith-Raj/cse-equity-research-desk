# Autonomous CSE Equity Research Desk

[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](https://www.python.org/)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000.svg)](https://nextjs.org/)
[![CI](https://github.com/Shimrith-Raj/cse-equity-research-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/Shimrith-Raj/cse-equity-research-desk/actions/workflows/ci.yml)

An open-source, **10-agent autonomous equity research desk** built for **Colombo Stock Exchange (CSE)** listed companies (`JKH.N0000`, `SAMP.N0000`, `DIAL.N0000`, `LOLC.N0000`, `HAYL.N0000`).

> **Core Principle:** *"Models reason, software computes, agents orchestrate, and systems verify."*

- **10-Agent Hub-and-Spoke Network** with a live animated localhost network diagram showing how every agent communicates in real time via SSE.
- **AST-Guarded Python Code Sandbox** computing ratios (ROE, P/E, P/B, D/E, margins), DCF valuation, and a **500-path Monte Carlo price trajectory simulator**.
- **Zero-Hallucination Math Verifier** that deterministically audits every cited number in the memo and self-heals errors in a targeted retry loop.
- **Token-Efficient by Design** — 6 deterministic/sandbox agents burn **0 LLM tokens**, specialist tiers use compact JSON digests (`≤300` tokens), and repeat runs are cached.
- **Claude & Antigravity Account Sign-In** — connect Anthropic Claude, Google/Antigravity (Gemini), OpenAI, or run in **zero-key local Demo Mode** at \$0 cost.

---

## 10-Agent Network Architecture

```mermaid
flowchart TD
    S1["1. Data Scout<br/>(0 tok · FactLedger)"] --> S4["4. Quant Analyst<br/>(0 tok · Sandbox)"]
    S2["2. Macro Economist<br/>(CBSL / FX / Tourism)"] --> S5["5. Valuation Modeler<br/>(0 tok · Sandbox DCF)"]
    S3["3. News Sentiment<br/>(Specialist Tier)"] --> S6["6. Trajectory Simulator<br/>(0 tok · 500-Path GBM)"]
    S4 --> S5
    S4 --> S6
    S4 --> S7["7. Commentary Auditor<br/>(Mgmt vs. Reality)"]
    S5 --> S6
    S4 --> S8["8. Risk Advocate<br/>(Devil's Advocate)"]
    S6 --> S8
    S7 --> S8
    S2 --> S8
    S1 & S2 & S3 & S4 & S5 & S6 & S7 & S8 --> HUB["9. Memo Synthesizer<br/>(Central Hub Model)"]
    HUB --> VER["10. Math Verifier<br/>(0 tok · Claim Audit)"]
    VER -->|"Mismatch (max 2 retries)"| HUB
    VER -->|"100% Verified"| OUT["Cited Research Memo +<br/>Fan Chart + Audit Scorecard"]
```

---

## Quickstart (Zero API Keys Required)

### 1. Start the Backend API (Terminal 1)
```bash
cd backend
uv sync --dev
uv run cse-desk serve --port 8000
```

### 2. Start the Live Localhost Dashboard (Terminal 2)
```bash
cd frontend
npm ci
npm run dev
```

Open **http://localhost:3000** in your browser, pick any CSE ticker (`JKH.N0000`, `SAMP.N0000`, `DIAL.N0000`, `LOLC.N0000`, `HAYL.N0000`), optionally toggle **"Simulate Math Error (Self-Heal)"**, and click **Run 10-Agent Desk**.

### CLI Usage
```bash
cd backend
uv run cse-desk list
uv run cse-desk analyze JKH.N0000 --out jkh_memo.md
```

---

## Token-Efficiency Design

| Agent | Execution Engine | Token Cap | Role |
|---|---|---:|---|
| `data_scout` | Deterministic Python | `0` | CSE filings, 4Q financials, 60D price history -> `FactLedger` |
| `macro_economist` | Deterministic Python | `0–150` | CBSL OPR/AWPLR, LKR/USD, CCPI, SLTDA sensitivity |
| `news_sentiment` | Specialist LLM | `≤250` | News & CSE disclosure sentiment -> regime drift |
| `quant_analyst` | AST Python Sandbox | `0` | ROE, P/E, P/B, D/E, margins, YoY growth |
| `valuation_modeler` | AST Python Sandbox | `0` | DCF fair value (CBSL WACC) + peer multiples |
| `trajectory_simulator` | AST Python Sandbox | `0` | Seeded 500-path 90D GBM Monte Carlo fan chart |
| `commentary_auditor` | Specialist LLM | `≤300` | Management claims vs. actuals (`aligned`/`spin`/`contradiction`) |
| `risk_advocate` | Specialist LLM | `≤300` | FX, rate, leverage, CSE liquidity stress test |
| `memo_synthesizer` | **Central Hub LLM** | `≤1400` | Cited equity research memo (delta-only retries) |
| `math_verifier` | Deterministic Python | `0` | Regex + ledger audit within `0.5%` / `0.05` tolerance |

---

## Live Accounts & Configuration

Copy `.env.example` to `.env` or connect directly inside the dashboard's **Models** panel (top right):
- `CSE_DESK_LLM_MODE=demo|live`
- `CSE_DESK_HUB_MODEL=gemini/gemini-2.5-pro` (or `claude-sonnet-4-5`, `gpt-4o`)
- `CSE_DESK_SPECIALIST_MODEL=gemini/gemini-2.5-flash` (or `claude-haiku-4-5`)
- `CSE_DESK_DATA_MODE=hybrid|live|fixture`
- `CSE_DESK_SANDBOX_BACKEND=local|docker|e2b`

## Testing

```bash
# Backend
cd backend && uv run ruff check src tests && uv run pytest -v

# Frontend
cd frontend && npm run lint && npm run build
```

## Documentation
- [CONTEXT_PLAN.md](CONTEXT_PLAN.md) — GitHub research synthesis & full engineering blueprint
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Pipeline stages, SSE schema, and security model
- [CONTRIBUTING.md](CONTRIBUTING.md) — Adding new CSE tickers, ratios, and sandbox adapters

## Disclaimer
This project is an open-source research and engineering demonstration. It does **not** constitute financial or investment advice.

## License
MIT © 2026 Shimrith-Raj
