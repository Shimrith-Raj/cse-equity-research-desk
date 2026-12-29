import pytest

from cse_desk.pipeline.orchestrator import orchestrator


@pytest.mark.parametrize("ticker", ["JKH.N0000", "SAMP.N0000", "DIAL.N0000", "LOLC.N0000", "HAYL.N0000"])
async def test_full_10_agent_pipeline_all_tickers(ticker: str) -> None:
    result = await orchestrator.run_sync(
        ticker=ticker,
        data_mode="fixture",
        inject_error_demo=False,
        force_refresh=True,
    )
    assert result.ticker == ticker
    assert len(result.agent_statuses) == 10
    assert all(st == "verified" for st in result.agent_statuses.values())
    assert result.verification_report.passed is True
    assert result.verification_report.pass_rate_pct == 100.0
    assert len(result.sandbox_artifacts) == 3
    assert all(a.ast_verified and a.success for a in result.sandbox_artifacts)
    assert result.trajectory.training_samples >= 50
    assert len(result.trajectory.sample_paths) == 12
    assert len(result.trajectory.backtest_predicted) > 0
    assert len(result.trajectory.training_steps) == 5
    assert result.token_usage.tokens_saved_by_sandbox > 0
    assert len(result.discrepancies) >= 2
    assert len(result.messages) >= 15
