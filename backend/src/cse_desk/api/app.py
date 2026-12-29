"""FastAPI application entrypoint for the Autonomous CSE Equity Research Desk."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from cse_desk import __version__
from cse_desk.api.routes import router
from cse_desk.config import settings


def create_app() -> FastAPI:
    app = FastAPI(
        title="Autonomous CSE Equity Research Desk API",
        version=__version__,
        description=(
            "Multi-agent Colombo Stock Exchange (CSE) equity research system with "
            "AST-guarded Python sandbox, historical-graph-trained trajectory simulator, "
            "and zero-hallucination math verification."
        ),
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[*settings.cors_origins, "http://localhost:3001", "http://127.0.0.1:3001"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(router, prefix="/api")
    return app


app = create_app()
