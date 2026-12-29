"""Rich Typer CLI for the Autonomous CSE Equity Research Desk."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Annotated

import typer
import uvicorn
from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from cse_desk.data.repository import data_repository
from cse_desk.pipeline.orchestrator import orchestrator, render_markdown

app = typer.Typer(
    name="cse-desk",
    help="Autonomous 10-agent Colombo Stock Exchange (CSE) Equity Research Desk.",
    add_completion=False,
)
console = Console()


@app.command("list")
def list_tickers() -> None:
    """List supported Colombo Stock Exchange (CSE) tickers."""
    companies = data_repository.list_companies()
    table = Table(title="CSE Equity Research Universe", show_header=True, header_style="bold cyan")
    table.add_column("Ticker", style="bold white")
    table.add_column("Company")
    table.add_column("Sector")
    table.add_column("Spot (LKR)", justify="right")
    table.add_column("Chg %", justify="right")
    table.add_column("Mkt Cap (Bn)", justify="right")
    for c in companies:
        chg_color = "green" if c["change_pct"] >= 0 else "red"
        table.add_row(
            c["ticker"],
            c["name"],
            c["sector"],
            f"{c['share_price_lkr']:.2f}",
            f"[{chg_color}]{c['change_pct']:+.2f}%[/{chg_color}]",
            f"{c['market_cap_lkr_bn']:.2f}",
        )
    console.print(table)


@app.command("analyze")
def analyze(
    ticker: Annotated[str, typer.Argument(help="CSE ticker, e.g. JKH.N0000")],
    data_mode: Annotated[str, typer.Option("--data-mode", help="hybrid | live | fixture")] = "fixture",
    inject_error: Annotated[bool, typer.Option("--inject-error", help="Demonstrate Math Verifier self-heal")] = False,
    out: Annotated[Path | None, typer.Option("--out", help="Write cited Markdown memo to file")] = None,
) -> None:
    """Run the full 10-agent equity research pipeline for a CSE ticker."""
    console.print(Panel.fit(f"[bold cyan]Running 10-Agent CSE Research Desk[/] · [bold]{ticker}[/]"))
    result = asyncio.run(
        orchestrator.run_sync(
            ticker=ticker,
            data_mode=data_mode,
            inject_error_demo=inject_error,
            force_refresh=True,
        )
    )

    color = "green" if result.memo.rating == "BUY" else ("red" if result.memo.rating == "SELL" else "yellow")
    console.print(
        Panel(
            f"[bold]{result.company_name} ({result.ticker})[/]\n"
            f"Rating: [{color}]{result.memo.rating}[/{color}] | "
            f"Spot: LKR {result.memo.current_price_lkr:.2f} | "
            f"12M Target: LKR {result.memo.target_price_lkr:.2f} ({result.memo.upside_pct:+.2f}%)\n"
            f"Math Gate: [{'green' if result.verification_report.passed else 'red'}]"
            f"{result.verification_report.verified_count}/{result.verification_report.total_claims} verified "
            f"({result.verification_report.pass_rate_pct:.1f}%)[/] · "
            f"Attempts: {result.memo.verification_attempts}\n"
            f"Trajectory Model: {result.trajectory.training_samples} sessions · "
            f"MAPE {result.trajectory.backtest_mape_pct:.2f}% · 90D Base LKR {result.trajectory.base[-1]:.2f}\n"
            f"Tokens: {result.token_usage.total_tokens:,} · Saved by Sandbox: ~{result.token_usage.tokens_saved_by_sandbox:,}",
            title="Research Memo Summary",
            border_style="cyan",
        )
    )

    if out is not None:
        out.write_text(render_markdown(result), encoding="utf-8")
        console.print(f"[green]Wrote cited Markdown memo to {out}[/green]")


@app.command("serve")
def serve(
    host: Annotated[str, typer.Option("--host", help="Bind host")] = "127.0.0.1",
    port: Annotated[int, typer.Option("--port", help="Bind port")] = 8000,
    reload: Annotated[bool, typer.Option("--reload", help="Enable hot reload")] = False,
) -> None:
    """Start the FastAPI backend server for the live localhost dashboard."""
    uvicorn.run("cse_desk.api.app:app", host=host, port=port, reload=reload)
