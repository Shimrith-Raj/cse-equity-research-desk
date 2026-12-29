"""Typed async DAG orchestrator managing all 10 agents, SSE fan-out, and run caching."""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime
from uuid import uuid4

from cse_desk.agents import (
    run_commentary_auditor,
    run_data_scout,
    run_macro_economist,
    run_math_verifier,
    run_memo_synthesizer,
    run_news_sentiment,
    run_quant_analyst,
    run_risk_advocate,
    run_trajectory_simulator,
    run_valuation_modeler,
)
from cse_desk.agents.base import RunContext, utc_now_iso
from cse_desk.auth.manager import AuthManager, auth_manager
from cse_desk.config import settings
from cse_desk.data.repository import data_repository
from cse_desk.llm.client import LLMClient, TokenTracker
from cse_desk.models.memo import AGENT_METADATA, PipelineEvent, RunResult
from cse_desk.sandbox.base import get_sandbox_backend


def render_markdown(run: RunResult) -> str:
    """Export a RunResult into a clean, institutional, cited Markdown research memo."""
    lines = [
        f"# {run.memo.company_name} ({run.memo.ticker}) — Equity Research Memo",
        "",
        f"**Rating:** `{run.memo.rating}` | **Conviction:** `{run.memo.conviction}` | "
        f"**Spot:** LKR {run.memo.current_price_lkr:.2f} | **12M Target:** LKR {run.memo.target_price_lkr:.2f} "
        f"({run.memo.upside_pct:+.2f}%)",
        "",
        f"**Math Verification Gate:** {'PASS' if run.verification_report.passed else 'REVIEW'} — "
        f"{run.verification_report.verified_count}/{run.verification_report.total_claims} claims verified "
        f"({run.verification_report.pass_rate_pct:.1f}%) across {run.memo.verification_attempts} attempt(s).",
        f"**Token Usage:** {run.token_usage.total_tokens:,} tokens | Est. Cost: ${run.token_usage.estimated_cost_usd:.4f} | "
        f"Sandbox Savings: ~{run.token_usage.tokens_saved_by_sandbox:,} tokens",
        "",
        "## Executive Thesis",
        run.memo.thesis,
        "",
    ]

    for sec in run.memo.sections:
        lines.extend([f"## {sec.title}", sec.content, ""])

    lines.extend([
        "## Management Commentary vs. Verified Numbers",
        "| Speaker | Verdict | Metric | Actual | Source |",
        "|---|---|---|---|---|",
    ])
    for d in run.discrepancies:
        lines.append(
            f"| {d.speaker} ({d.role}) | **{d.verdict.upper()}** | `{d.actual_metric_id}` | "
            f"{d.actual_value} {d.actual_unit} | {d.source_doc} |"
        )

    lines.extend([
        "",
        "## Trained Trajectory Simulator Summary",
        f"- **Model:** {run.trajectory.model}",
        f"- **Data Source:** {run.trajectory.data_source_label} ({run.trajectory.training_samples} return samples)",
        f"- **Equation:** `{run.trajectory.equation_summary}`",
        f"- **Holdout Backtest:** MAPE {run.trajectory.backtest_mape_pct:.2f}% | Directional Acc. {run.trajectory.backtest_directional_acc_pct:.1f}%",
        f"- **90D Forecast:** Bear LKR {run.trajectory.bear[-1]:.2f} | Base LKR {run.trajectory.base[-1]:.2f} | Bull LKR {run.trajectory.bull[-1]:.2f}",
        f"- **Risk:** 95% VaR -{run.trajectory.var_95_pct:.2f}% | Support LKR {run.trajectory.support_level:.2f} | Resistance LKR {run.trajectory.resistance_level:.2f}",
        "",
        "---",
        f"*Generated at {run.completed_at} by Autonomous CSE Equity Research Desk (`{run.llm_mode}` mode). Not financial advice.*",
    ])
    return "\n".join(lines)


class DeskOrchestrator:
    """Manages active/completed runs, SSE subscribers, and token-saving result caching."""

    def __init__(self, auth: AuthManager | None = None) -> None:
        self._auth = auth or auth_manager
        self._runs: dict[str, RunResult] = {}
        self._cache: dict[tuple[str, str, bool, str], str] = {}
        self._events: dict[str, list[PipelineEvent]] = {}
        self._queues: dict[str, list[asyncio.Queue[PipelineEvent | None]]] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}

    def get_run(self, run_id: str) -> RunResult | None:
        return self._runs.get(run_id)

    def get_events(self, run_id: str) -> list[PipelineEvent]:
        return list(self._events.get(run_id, []))

    def subscribe(self, run_id: str) -> asyncio.Queue[PipelineEvent | None]:
        q: asyncio.Queue[PipelineEvent | None] = asyncio.Queue()
        self._queues.setdefault(run_id, []).append(q)
        return q

    def unsubscribe(self, run_id: str, q: asyncio.Queue[PipelineEvent | None]) -> None:
        subs = self._queues.get(run_id, [])
        if q in subs:
            subs.remove(q)

    async def _publish(self, event: PipelineEvent) -> None:
        self._events.setdefault(event.run_id, []).append(event)
        for q in list(self._queues.get(event.run_id, [])):
            await q.put(event)

    async def _close_stream(self, run_id: str) -> None:
        for q in list(self._queues.get(run_id, [])):
            await q.put(None)

    def start_run(
        self,
        ticker: str,
        data_mode: str = "hybrid",
        inject_error_demo: bool = False,
        force_refresh: bool = False,
    ) -> str:
        canonical = data_repository.normalize_ticker(ticker)
        cache_key = (canonical, data_mode, inject_error_demo, self._auth.llm_mode)

        if not force_refresh and cache_key in self._cache:
            cached_id = self._cache[cache_key]
            cached_run = self._runs.get(cached_id)
            if cached_run is not None:
                return cached_id

        run_id = f"run_{uuid4().hex[:10]}"
        self._events[run_id] = []
        self._queues[run_id] = []
        task = asyncio.create_task(
            self._execute_pipeline(
                run_id=run_id,
                ticker=canonical,
                data_mode=data_mode,
                inject_error_demo=inject_error_demo,
                cache_key=cache_key,
            )
        )
        self._tasks[run_id] = task
        return run_id

    async def run_sync(
        self,
        ticker: str,
        data_mode: str = "hybrid",
        inject_error_demo: bool = False,
        force_refresh: bool = True,
    ) -> RunResult:
        canonical = data_repository.normalize_ticker(ticker)
        run_id = f"run_{uuid4().hex[:10]}"
        self._events[run_id] = []
        self._queues[run_id] = []
        cache_key = (canonical, data_mode, inject_error_demo, self._auth.llm_mode)
        await self._execute_pipeline(
            run_id=run_id,
            ticker=canonical,
            data_mode=data_mode,
            inject_error_demo=inject_error_demo,
            cache_key=cache_key,
            step_delay_sec=0.0,
        )
        result = self._runs.get(run_id)
        if result is None:
            raise RuntimeError(f"Pipeline run {run_id} failed.")
        return result

    async def _execute_pipeline(
        self,
        run_id: str,
        ticker: str,
        data_mode: str,
        inject_error_demo: bool,
        cache_key: tuple[str, str, bool, str],
        step_delay_sec: float = 0.08,
    ) -> None:
        started_at = utc_now_iso()
        started_perf = time.perf_counter()

        tracker = TokenTracker()
        llm = LLMClient(auth=self._auth, tracker=tracker)
        sandbox = get_sandbox_backend(settings.sandbox_backend)

        ctx = RunContext(
            run_id=run_id,
            ticker=ticker,
            data_mode=data_mode,
            inject_error_demo=inject_error_demo,
            sandbox=sandbox,
            llm=llm,
            tracker=tracker,
            emit_cb=self._publish,
            agent_statuses={agent_id: "idle" for agent_id in AGENT_METADATA},
        )

        try:
            # Stage 1: Data Scout + Macro Economist + News Sentiment concurrently
            await asyncio.gather(
                run_data_scout(ctx),
                run_macro_economist(ctx),
                run_news_sentiment(ctx),
            )
            if step_delay_sec:
                await asyncio.sleep(step_delay_sec)

            # Stage 2a: Quant Analyst in sandbox
            await run_quant_analyst(ctx)
            if step_delay_sec:
                await asyncio.sleep(step_delay_sec)

            # Stage 2b: Valuation Modeler & Commentary Auditor concurrently
            await asyncio.gather(
                run_valuation_modeler(ctx),
                run_commentary_auditor(ctx),
            )
            if step_delay_sec:
                await asyncio.sleep(step_delay_sec)

            # Stage 2c: Trajectory Simulator (uses historical graph + valuation target + sentiment)
            await run_trajectory_simulator(ctx)
            if step_delay_sec:
                await asyncio.sleep(step_delay_sec)

            # Stage 3: Devil's-advocate Risk Advocate
            await run_risk_advocate(ctx)
            if step_delay_sec:
                await asyncio.sleep(step_delay_sec)

            # Stage 4: Central Hub Memo Synthesizer <-> Zero-Hallucination Math Verifier loop
            feedback: list[str] | None = None
            max_attempts = settings.max_verification_retries + 1
            for attempt in range(1, max_attempts + 1):
                memo = await run_memo_synthesizer(
                    ctx, attempt=attempt, verification_feedback=feedback
                )
                report = await run_math_verifier(ctx, memo=memo, attempt=attempt)
                if report.passed:
                    break
                feedback = report.errors
                if step_delay_sec:
                    await asyncio.sleep(0.25)

            assert (
                ctx.dataset is not None
                and ctx.macro is not None
                and ctx.valuation is not None
                and ctx.trajectory is not None
                and ctx.memo is not None
            )

            duration_ms = round((time.perf_counter() - started_perf) * 1000.0, 1)
            result = RunResult(
                run_id=run_id,
                ticker=ticker,
                company_name=ctx.dataset.profile.name,
                sector=ctx.dataset.profile.sector,
                data_mode=data_mode,
                llm_mode=llm.mode,
                sandbox_backend=sandbox.name,
                cached=False,
                inject_error_demo=inject_error_demo,
                started_at=started_at,
                completed_at=datetime.now(UTC).isoformat(),
                duration_ms=duration_ms,
                macro=ctx.macro,
                facts=list(ctx.facts.values()),
                metrics=list(ctx.metrics.values()),
                valuation=ctx.valuation,
                trajectory=ctx.trajectory,
                discrepancies=ctx.discrepancies,
                sentiment_score=ctx.sentiment_score,
                sentiment_summary=ctx.sentiment_summary,
                macro_summary=ctx.macro_summary,
                risk_summary=ctx.risk_summary,
                memo=ctx.memo,
                verification_report=ctx.verification_history[-1],
                verification_history=ctx.verification_history,
                sandbox_artifacts=ctx.sandbox_artifacts,
                messages=ctx.messages,
                token_usage=tracker.snapshot(),
                agent_statuses=ctx.agent_statuses,
                agent_outputs=ctx.agent_outputs,
            )

            self._runs[run_id] = result
            self._cache[cache_key] = run_id

            await self._publish(
                PipelineEvent(
                    event_type="run_completed",
                    run_id=run_id,
                    timestamp=result.completed_at,
                    summary=f"Completed 10-agent research desk for {ticker} in {duration_ms:.0f} ms",
                    payload=result.model_dump(),
                )
            )
        except Exception as exc:
            await self._publish(
                PipelineEvent(
                    event_type="run_error",
                    run_id=run_id,
                    timestamp=utc_now_iso(),
                    summary=str(exc),
                )
            )
        finally:
            await self._close_stream(run_id)


orchestrator = DeskOrchestrator()
