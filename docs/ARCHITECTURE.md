# Architecture Deep Dive

## 1. Execution Flow

Every research run (`POST /api/runs`) creates an isolated `RunState` and executes four staged phases over an async `MessageBus`:

1. **Stage 1 — Concurrent Intelligence Gathering**
   - `data_scout` (0 LLM tokens): Loads CSE company profile, 4-quarter financial statements, 60-day price series, disclosures, and news into `FactLedger`.
   - `macro_economist` (0–150 tokens): Pulls CBSL policy rates, LKR/USD spot, CCPI inflation, and SLTDA tourist arrivals; emits macro sensitivity scores.
   - `news_sentiment` (specialist tier, ≤250 tokens): Scores news & disclosures and produces a normalized drift signal (`-1.0` to `+1.0`).
2. **Stage 2 — Sandboxed Quantitative Modeling & Cross-Check**
   - `quant_analyst` (0 LLM tokens): Executes an AST-validated Python script in the sandbox to compute ROE, P/E, P/B, D/E, margins, YoY growth, and cash conversion.
   - In parallel after `quant_analyst`:
     - `valuation_modeler` (0 LLM tokens): Runs a DCF + P/E & P/B peer valuation script in the sandbox.
     - `trajectory_simulator` (0 LLM tokens): Runs a seeded 500-path GBM Monte Carlo 90-day trajectory simulator in the sandbox (incorporating sentiment drift and valuation mean-reversion).
     - `commentary_auditor` (specialist tier, ≤300 tokens): Cross-checks management quotes against verified ratios (`aligned` / `spin` / `contradiction`).
3. **Stage 3 — Adversarial Risk Review**
   - `risk_advocate` (specialist tier, ≤300 tokens): Stress-tests FX, CBSL interest rate, leverage, and CSE free-float liquidity risks.
4. **Stage 4 — Central Hub Synthesis & Self-Healing Verification Loop**
   - `memo_synthesizer` (flagship Hub Model, ≤1400 tokens): Synthesizes compact typed digests from all 8 upstream agents into a cited `EquityResearchMemo`.
   - `math_verifier` (0 LLM tokens): Extracts every inline `[FACT_*]` / `[METRIC_*]` citation paired with its numeric figure and verifies against the ledgers within tolerance (`0.5%` relative or `0.05` absolute). Any mismatch or uncited metric triggers a delta-only `audit_feedback` retry back to `memo_synthesizer` (up to 2 retries).

## 2. Live SSE Event Stream

`GET /api/runs/{run_id}/stream` streams newline-delimited Server-Sent Events (`text/event-stream`):
- `agent_status`: Node state transitions (`idle`, `running`, `sandbox`, `verified`, `retrying`, `failed`).
- `agent_message`: Inter-agent packets (`from_agent`, `to_agent`, `kind`, `summary`, `tokens_used`).
- `sandbox_result`: Executed Python source code, AST validation status, duration (ms), stdout, and parsed JSON metrics.
- `trajectory_ready`: Historical series + 90-day Monte Carlo percentile fan bands (`p10`, `p25`, `p50`, `p75`, `p90`, `bull`, `base`, `bear`).
- `verification_attempt`: Claim-by-claim audit results, pass rate, and retry count.
- `token_update`: Live token budget, estimated USD cost, and sandbox token savings.
- `run_completed`: Final `RunResult` payload.

## 3. Security Model

- **AST Allowlist Guard**: Every script is parsed via Python's `ast` module before subprocess launch. Dangerous imports, builtins (`eval`, `exec`, `open`, `__import__`, `getattr`), and dunder attribute access raise `SandboxSecurityError`.
- **Isolated Subprocess**: Default `local` sandbox executes `sys.executable -I -S` inside a temporary directory with stripped environment variables and a 10-second wall-clock timeout.
- **Session Credentials**: User-supplied API keys live in memory and an ignored local `.cse_desk_session.json` file; the backend never scrapes or bypasses protected host credentials.
