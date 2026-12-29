# Contributing to Autonomous CSE Equity Research Desk

Thank you for helping build an open-source, institutional-grade AI equity research desk for the Colombo Stock Exchange (CSE)!

## Local Development Setup

### 1. Backend (`backend/`)
```bash
cd backend
uv sync --dev
uv run ruff check src tests
uv run pytest -v
uv run cse-desk serve --port 8000
```

### 2. Frontend (`frontend/`)
```bash
cd frontend
npm ci
npm run lint
npm run build
npm run dev
```

## How to Contribute

### Adding a New CSE Ticker
1. Add a JSON fixture in `backend/src/cse_desk/data/fixtures/<symbol>.json` matching the schema of `jkh.json` (include 4 quarters, 60-day price history, disclosures, news items, and management quotes).
2. Register the ticker in `backend/src/cse_desk/data/repository.py`.
3. Add or update assertions in `backend/tests/test_pipeline.py`.

### Adding a New Quantitative Ratio or Simulation
- Place deterministic Python formulas inside `quant_analyst.py`, `valuation_modeler.py`, or `trajectory_simulator.py`.
- Only use AST-allowlisted standard library modules (`math`, `statistics`, `decimal`, `json`, `datetime`, `random`).
- Emit a structured `ComputedMetric` with a unique `METRIC_*` ID so `math_verifier` can verify it automatically.

### Adding a New Sandbox Backend
- Subclass `SandboxBackend` in `backend/src/cse_desk/sandbox/base.py`.
- Enforce AST validation, execution timeout, and stripped network/environment permissions.
- Register the backend in `get_sandbox_backend()`.

## Pull Request Checklist
- [ ] `uv run ruff check src tests` passes cleanly.
- [ ] `uv run pytest -v` passes with 100% green tests.
- [ ] `npm run lint` and `npm run build` succeed with no errors.
- [ ] No API keys, `.env`, or `.cse_desk_session.json` files are committed.
- [ ] Every numeric metric generated in code is verifiable via `FactLedger` or `MetricLedger`.
