# CONTEXT_PLAN.md — Autonomous CSE Equity Research Desk

> **Engineering North Star:** *"Models reason, software computes, agents orchestrate, and systems verify."*

This document captures the research synthesis, architectural decisions, token-efficiency design, security contracts, and implementation roadmap for **`Shimrith-Raj/cse-equity-research-desk`** — an open-source, institutional-grade 10-agent equity research desk built for the **Colombo Stock Exchange (CSE)**.

---

## 1. Open-Source Research Synthesis

Architectural patterns adopted from leading open-source AI finance and CSE repositories:

| Repository | Pattern Adopted | How It Maps to Our Desk |
|---|---|---|
| `TauricResearch/TradingAgents` | Parallel specialist analysts + adversarial critique + risk manager gate | Stage 1 runs Data Scout, Macro Economist, and News Sentiment concurrently; `risk_advocate` acts as devil's advocate before synthesis. |
| `AI4Finance-Foundation/FinRobot` | *"Models reason, software computes, agents orchestrate, systems verify"* + 3-tier CoT | Zero-LLM-token deterministic Python sandbox computes all ratios, DCF valuation, and Monte Carlo price paths. |
| `virattt/ai-hedge-fund` | Multi-specialist voting funneling into a single synthesizer | 9 specialist agents emit compact typed digests to the central `memo_synthesizer` hub model. |
| `OpenBB-finance/OpenBB` | Strict citation provenance + widget state bridge | Every figure in the memo carries a hoverable `[FACT_*]` or `[METRIC_*]` chip backed by raw CSE/CBSL sources or sandbox execution IDs. |
| `virattt/dexter` | Plan -> Execute -> Self-Validate -> Synthesize retry loop | `math_verifier` deterministically audits every cited numeric figure and sends delta-only feedback back to `memo_synthesizer` (up to 2 retries). |
| `microsoft/RD-Agent` | Hypothesis -> Code Execution -> Structured Feedback | Quant Analyst, Valuation Modeler, and Trajectory Simulator execute real Python scripts in an isolated sandbox and emit structured JSON envelopes. |
| `GH0STH4CKER/Colombo-Stock-Exchange-CSE-API-Documentation` | Unofficial `https://www.cse.lk/api/` POST endpoints | `CSEClient` wraps `companyInfoSummery` (`POST`, `application/x-www-form-urlencoded`) for live enrichment with short timeouts and deterministic fallback. |
| `heyisula/cse-unofficial-api-data-pipeline` | SLT market-hours awareness + `.N0000`/`.X0000` handling + caching | `DataRepository` caches runs and snapshots, normalizes voting/non-voting share classes, and runs seamlessly in `hybrid`, `live`, or `fixture` mode. |

---

## 2. Ten-Agent Hub-and-Spoke Network Architecture

Nine specialist agents converge on **one central Hub Model (`memo_synthesizer`)**, with a deterministic **Math Verifier (`math_verifier`)** closing the self-healing loop:

1. **`data_scout`** *(0 LLM tokens — deterministic)*: Fetches company profile, 4-quarter financial statements, 60-day historical prices, CSE disclosures, and news; builds the immutable `FactLedger`.
2. **`macro_economist`** *(0–150 tokens — hybrid deterministic + concise commentary)*: Analyzes CBSL policy rates (OPR/SDFR/SLFR/AWPLR), LKR/USD FX, CCPI inflation, and SLTDA tourist arrivals; emits FX/rate/tourism sector sensitivity scores.
3. **`news_sentiment`** *(Specialist tier, ≤250 tokens)*: Scores Sri Lankan corporate news & CSE announcements; outputs a regime drift adjustment (`-1.0` to `+1.0`) consumed by the trajectory simulator.
4. **`quant_analyst`** *(0 LLM tokens — Python Sandbox)*: Computes ROE, P/E, P/B, Debt-to-Equity, Gross/Operating/Net Margins, YoY Revenue & Net Income growth, and Cash Conversion Ratio; populates `MetricLedger`.
5. **`valuation_modeler`** *(0 LLM tokens — Python Sandbox)*: Runs DCF fair value using CBSL T-bill benchmark + equity risk premium (WACC), P/E & P/B peer-multiple implied prices, and 12-month target price / upside %.
6. **`trajectory_simulator`** *(0 LLM tokens — Python Sandbox)*: **Trains directly on the historical trading graph** (80/20 train/holdout split) via closed-form OLS **AR(1)** momentum, RiskMetrics **EWMA (λ=0.94)** volatility, and a 2-state **Markov regime** transition matrix; validates walk-forward backtest MAPE & directional accuracy on the 20% holdout; then runs a seeded **500-path 90-day Empirical Residual Bootstrap** anchored by valuation target & news sentiment drift. Emits Bull/Base/Bear curves, P10/P25/P50/P75/P90 fan bands, VaR 95%, support/resistance, and holdout backtest fit.
7. **`commentary_auditor`** *(Specialist tier, ≤300 tokens)*: Cross-checks management commentary quotes against actual sandbox-computed ratios; flags each statement as `aligned`, `spin`, or `contradiction`.
8. **`risk_advocate`** *(Specialist tier, ≤300 tokens)*: Devil's-advocate bear analyst stress-testing LKR/USD exposure, CBSL rate shocks, leverage, and CSE low-float liquidity risk.
9. **`memo_synthesizer`** *(**Central Hub Model**, flagship tier, ≤1400 tokens)*: Synthesizes compact typed digests from all 8 upstream agents into an institutional Equity Research Memo with inline `[FACT_*]` and `[METRIC_*]` citations. Accepts delta-only `audit_feedback` on retries.
10. **`math_verifier`** *(0 LLM tokens — deterministic Python)*: Extracts numeric claims + inline citations, validates every figure against `FactLedger` and `MetricLedger` within strict tolerance (`0.5%` relative or `0.05` absolute), catches uncited numbers and mismatches, and triggers a targeted rewrite loop (up to 2 retries) until 100% verified.

### Inter-Agent Communication Protocol
- **Structured Global State + MessageBus**: Agents communicate via compact typed Pydantic payloads (never bloated raw chat histories).
- Every message is recorded as an `AgentMessage` (`from_agent`, `to_agent`, `kind`, `summary`, `payload_preview`, `tokens_used`, `timestamp`) and broadcast over **SSE** so the localhost UI animates glowing packet dots traversing the live 10-agent network graph.

---

## 3. Token-Efficiency Architecture

1. **Deterministic Offload (6/10 core tasks at 0 LLM tokens)**: Data ingestion, ratio computation, DCF valuation, 500-path Monte Carlo simulation, and numeric verification run purely in Python.
2. **Compact `FactLedger` IDs**: Raw multi-quarter statements are never repeated across prompts; agents exchange short typed JSON digests (`~120–250` tokens).
3. **Tiered Model Routing**: Fast/low-cost specialist models (e.g., `gemini-2.5-flash` / `claude-haiku-4-5`) handle `news_sentiment`, `commentary_auditor`, and `risk_advocate` with hard `max_tokens=300` caps. Only `memo_synthesizer` uses the flagship hub model (`max_tokens=1400`).
4. **Delta-Only Self-Healing Retries**: When `math_verifier` flags a mismatch, only the offending claim IDs and expected values are sent back to `memo_synthesizer`.
5. **Run Caching**: Completed runs are cached in memory by `(ticker, data_mode, inject_error_demo)` for 0-token repeat dashboard loads unless `force_refresh=true`.
6. **Live Efficiency Telemetry**: Every run tracks `prompt_tokens`, `completion_tokens`, `estimated_cost_usd`, and `tokens_saved_by_sandbox`.

---

## 4. Sandbox Security Contract

All dynamically generated quantitative, valuation, and simulation scripts pass through `cse_desk.sandbox`:

- **Layer 1 — `ast_guard.py`**: Parses source via `ast.parse()` prior to execution.
  - Allowed imports only: `math`, `statistics`, `decimal`, `json`, `datetime`, `random`.
  - Blocked calls/names: `eval`, `exec`, `compile`, `__import__`, `open`, `input`, `globals`, `locals`, `vars`, `getattr`, `setattr`, `delattr`, `breakpoint`, `exit`, `quit`.
  - Blocked dunder attribute access (`__class__`, `__subclasses__`, `__globals__`, etc.).
- **Layer 2 — Execution Backend (`SandboxBackend` ABC)**:
  - `local` (default, zero-config): `sys.executable -I -S` inside an isolated `TemporaryDirectory()` with stripped environment variables, JSON over `stdin`/`stdout`, and strict wall-clock timeout (default `10s`).
  - `docker` (optional): Ephemeral `python:3.12-slim` container with `--network=none --read-only --memory=256m --cpus=0.5`.
  - `e2b` (optional): Cloud Firecracker microVM via E2B Code Interpreter SDK.

---

## 5. Account Sign-In & Model Routing

The local dashboard provides a unified **Accounts & Model Routing** panel supporting sanctioned, documented auth flows only:
- **Claude Account (Anthropic)**: API key (`ANTHROPIC_API_KEY` or user-supplied in local session) + detection of whether the `claude` CLI is installed (`shutil.which`).
- **Antigravity / Google Account**: Gemini API key (`GEMINI_API_KEY` or user-supplied) + detection of whether `agy` / `gcloud` CLI is installed.
- **OpenAI Account**: Optional `OPENAI_API_KEY`.
- **Zero-Key Demo Mode** (default): Deterministic local simulation running the *real* AST sandbox, *real* Monte Carlo simulator, and *real* Math Verifier at \$0 cost.

Users can assign separate providers/models to the **Hub Model** (`memo_synthesizer`) and **Specialist Tier** (`news_sentiment`, `commentary_auditor`, `risk_advocate`).

---

## 6. Sri Lanka / CSE Domain Guardrails

- **Share Class Handling**: Preserves `.N0000` (voting) and `.X0000` (non-voting) CSE symbols.
- **Macro Benchmarks**: Uses CBSL policy rates (OPR, SDFR, SLFR, AWPLR) and Treasury bill risk-free assumptions for WACC, LKR/USD FX exposure for exporters/telcos/leisure, and SLTDA tourist arrivals for hospitality conglomerates (`JKH.N0000`).
- **Liquidity Caveat**: `risk_advocate` explicitly evaluates CSE free-float / daily turnover sensitivity so thin-volume moves are flagged.
- **Offline Reliability**: Curated fixtures cover 5 CSE blue chips (`JKH.N0000`, `SAMP.N0000`, `DIAL.N0000`, `LOLC.N0000`, `HAYL.N0000`) plus `macro_cbsl.json`, each including aligned, spin, and contradictory management quotes.

---

## 7. Localhost Stack & Verification Checklist

- **Backend**: `backend/` (`uv`, Python 3.12+, FastAPI, Uvicorn, Pydantic v2, LiteLLM, Typer, Rich, Pytest, Ruff).
- **Frontend**: `frontend/` (Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, `lucide-react`).
- **Verification**:
  - `uv run ruff check src tests`
  - `uv run pytest -v` (AST guard, sandbox execution & timeout, math verifier + self-heal retry, 10-agent pipeline, API/SSE/auth routes)
  - `uv run cse-desk list` & `uv run cse-desk analyze JKH.N0000`
  - `npm run lint` & `npm run build`
