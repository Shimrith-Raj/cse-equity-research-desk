"""API routes for runs, SSE streaming, CSE companies, CBSL macro, and provider auth."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncGenerator
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse, StreamingResponse
from pydantic import BaseModel

from cse_desk import __version__
from cse_desk.auth.manager import auth_manager
from cse_desk.config import settings
from cse_desk.data.repository import data_repository
from cse_desk.models.auth import (
    AuthStatusResponse,
    ConnectAccountRequest,
    ProviderId,
    RoutingConfigRequest,
    VerifyCliRequest,
    VerifyCliResponse,
)
from cse_desk.models.memo import AGENT_METADATA
from cse_desk.pipeline.orchestrator import orchestrator, render_markdown

router = APIRouter()


class StartRunRequest(BaseModel):
    ticker: str
    data_mode: str = "hybrid"
    inject_error_demo: bool = False
    force_refresh: bool = False


class DisconnectRequest(BaseModel):
    provider: ProviderId


@router.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": __version__,
        "llm_mode": auth_manager.llm_mode,
        "hub_model": auth_manager.hub_model,
        "specialist_model": auth_manager.specialist_model,
        "data_mode": settings.data_mode,
        "sandbox_backend": settings.sandbox_backend,
        "agent_count": len(AGENT_METADATA),
    }


@router.get("/agents")
async def list_agents() -> list[dict[str, str]]:
    return [{"id": k, **v} for k, v in AGENT_METADATA.items()]


@router.get("/companies")
async def list_companies() -> list[dict[str, Any]]:
    return data_repository.list_companies()


@router.get("/macro")
async def get_macro(data_mode: str = Query(default="hybrid")) -> dict[str, Any]:
    macro = await data_repository.get_macro(data_mode=data_mode)
    return macro.model_dump()


@router.get("/auth/status", response_model=AuthStatusResponse)
async def auth_status() -> AuthStatusResponse:
    return auth_manager.get_status()


@router.post("/auth/connect", response_model=AuthStatusResponse)
async def auth_connect(req: ConnectAccountRequest) -> AuthStatusResponse:
    try:
        return auth_manager.connect(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/auth/verify-cli", response_model=VerifyCliResponse)
async def auth_verify_cli(req: VerifyCliRequest) -> VerifyCliResponse:
    return await auth_manager.verify_cli_session(req.provider, req.cli_binary)


@router.post("/auth/disconnect", response_model=AuthStatusResponse)
async def auth_disconnect(req: DisconnectRequest) -> AuthStatusResponse:
    return auth_manager.disconnect(req.provider)


@router.post("/auth/routing", response_model=AuthStatusResponse)
async def auth_routing(req: RoutingConfigRequest) -> AuthStatusResponse:
    return auth_manager.update_routing(req)


@router.post("/runs")
async def start_run(req: StartRunRequest) -> dict[str, Any]:
    try:
        canonical = data_repository.normalize_ticker(req.ticker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    run_id = orchestrator.start_run(
        ticker=canonical,
        data_mode=req.data_mode,
        inject_error_demo=req.inject_error_demo,
        force_refresh=req.force_refresh,
    )
    already_done = orchestrator.get_run(run_id) is not None
    return {
        "run_id": run_id,
        "ticker": canonical,
        "cached": already_done and not req.force_refresh,
        "stream_url": f"/api/runs/{run_id}/stream",
    }


@router.get("/runs/{run_id}/stream")
async def stream_run(run_id: str) -> StreamingResponse:
    async def event_generator() -> AsyncGenerator[str, None]:
        # Replay existing events first so late subscribers see the full animation
        existing = orchestrator.get_events(run_id)
        for ev in existing:
            yield f"data: {json.dumps(ev.model_dump())}\n\n"
            if ev.event_type in ("run_completed", "run_error"):
                return

        if orchestrator.get_run(run_id) is not None:
            return

        queue = orchestrator.subscribe(run_id)
        try:
            while True:
                try:
                    ev = await asyncio.wait_for(queue.get(), timeout=20.0)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if ev is None:
                    break
                yield f"data: {json.dumps(ev.model_dump())}\n\n"
                if ev.event_type in ("run_completed", "run_error"):
                    break
        finally:
            orchestrator.unsubscribe(run_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/runs/{run_id}")
async def get_run(run_id: str) -> dict[str, Any]:
    run = orchestrator.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found or still running.")
    return run.model_dump()


@router.get("/runs/{run_id}/export/markdown", response_class=PlainTextResponse)
async def export_markdown(run_id: str) -> PlainTextResponse:
    run = orchestrator.get_run(run_id)
    if run is None:
        raise HTTPException(status_code=404, detail=f"Run '{run_id}' not found.")
    md = render_markdown(run)
    filename = f"{run.ticker.replace('.', '_')}_research_memo.md"
    return PlainTextResponse(
        content=md,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
