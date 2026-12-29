"""Shared RunContext and event/message helpers for the 10-agent research network."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from cse_desk.llm.client import LLMClient, TokenTracker
from cse_desk.models.financial import CompanyDataset, MacroSnapshot
from cse_desk.models.ledger import (
    ComputedMetric,
    DiscrepancyFlag,
    FactEntry,
    TrajectorySimulation,
    ValuationResult,
    VerificationReport,
)
from cse_desk.models.memo import (
    AgentId,
    AgentMessage,
    AgentStatus,
    EquityResearchMemo,
    PipelineEvent,
    SandboxArtifact,
)
from cse_desk.sandbox.base import SandboxBackend


def utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


@dataclass
class RunContext:
    run_id: str
    ticker: str
    data_mode: str
    inject_error_demo: bool
    sandbox: SandboxBackend
    llm: LLMClient
    tracker: TokenTracker
    emit_cb: Callable[[PipelineEvent], Awaitable[None]]

    dataset: CompanyDataset | None = None
    macro: MacroSnapshot | None = None

    facts: dict[str, FactEntry] = field(default_factory=dict)
    metrics: dict[str, ComputedMetric] = field(default_factory=dict)
    valuation: ValuationResult | None = None
    trajectory: TrajectorySimulation | None = None
    discrepancies: list[DiscrepancyFlag] = field(default_factory=list)
    sandbox_artifacts: list[SandboxArtifact] = field(default_factory=list)
    messages: list[AgentMessage] = field(default_factory=list)
    agent_statuses: dict[str, str] = field(default_factory=dict)
    agent_outputs: dict[str, str] = field(default_factory=dict)

    macro_summary: str = ""
    sentiment_score: float = 0.0
    sentiment_summary: str = ""
    risk_summary: str = ""
    memo: EquityResearchMemo | None = None
    verification_history: list[VerificationReport] = field(default_factory=list)
    _lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def set_status(
        self,
        agent_id: AgentId,
        status: AgentStatus,
        summary: str = "",
        latency_ms: float | None = None,
    ) -> None:
        self.agent_statuses[agent_id] = status
        if summary:
            self.agent_outputs[agent_id] = summary
        await self.emit_cb(
            PipelineEvent(
                event_type="agent_status",
                run_id=self.run_id,
                timestamp=utc_now_iso(),
                agent_id=agent_id,
                status=status,
                latency_ms=latency_ms,
                summary=summary,
            )
        )

    async def send_message(
        self,
        from_agent: AgentId,
        to_agent: AgentId,
        kind: str,
        summary: str,
        payload_preview: str = "",
        tokens_used: int = 0,
    ) -> AgentMessage:
        msg = AgentMessage(
            id=f"msg_{uuid4().hex[:8]}",
            from_agent=from_agent,
            to_agent=to_agent,
            kind=kind,  # type: ignore[arg-type]
            summary=summary,
            payload_preview=payload_preview[:240],
            tokens_used=tokens_used,
            timestamp=utc_now_iso(),
        )
        async with self._lock:
            self.messages.append(msg)
        await self.emit_cb(
            PipelineEvent(
                event_type="agent_message",
                run_id=self.run_id,
                timestamp=msg.timestamp,
                agent_id=from_agent,
                summary=summary,
                payload=msg.model_dump(),
            )
        )
        return msg

    async def emit_tokens(self) -> None:
        await self.emit_cb(
            PipelineEvent(
                event_type="token_update",
                run_id=self.run_id,
                timestamp=utc_now_iso(),
                payload=self.tracker.snapshot().model_dump(),
            )
        )

    async def add_sandbox_artifact(self, artifact: SandboxArtifact) -> None:
        async with self._lock:
            self.sandbox_artifacts.append(artifact)
        await self.emit_cb(
            PipelineEvent(
                event_type="sandbox_result",
                run_id=self.run_id,
                timestamp=utc_now_iso(),
                agent_id=artifact.agent_id,
                summary=f"{artifact.title} ({artifact.duration_ms} ms)",
                payload=artifact.model_dump(),
            )
        )

    def ledger_value_map(self) -> dict[str, tuple[float, str, str]]:
        """Combined lookup for deterministic math verification: id -> (value, unit, label)."""
        lookup: dict[str, tuple[float, str, str]] = {}
        for fid, entry in self.facts.items():
            lookup[fid] = (entry.value, entry.unit, entry.label)
        for mid, metric in self.metrics.items():
            lookup[mid] = (metric.value, metric.unit, metric.name)
        return lookup

    def add_facts(self, entries: list[FactEntry]) -> None:
        for e in entries:
            self.facts[e.fact_id] = e

    def add_metrics(self, entries: list[ComputedMetric]) -> None:
        for m in entries:
            self.metrics[m.metric_id] = m

    def compact_fact_digest(self) -> dict[str, Any]:
        return {k: f"{v.value} {v.unit}" for k, v in self.facts.items()}

    def compact_metric_digest(self) -> dict[str, Any]:
        return {k: f"{v.value} {v.unit}" for k, v in self.metrics.items()}
