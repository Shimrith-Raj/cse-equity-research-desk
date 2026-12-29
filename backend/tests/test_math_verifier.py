from cse_desk.agents.math_verifier import verify_memo_claims
from cse_desk.models.memo import EquityResearchMemo, MemoSection
from cse_desk.pipeline.orchestrator import orchestrator


def _make_memo(thesis: str) -> EquityResearchMemo:
    return EquityResearchMemo(
        ticker="JKH.N0000",
        company_name="John Keells Holdings PLC",
        sector="Capital Goods",
        headline="Test",
        rating="HOLD",
        current_price_lkr=22.8,
        target_price_lkr=24.0,
        upside_pct=5.26,
        conviction="MEDIUM",
        thesis=thesis,
        sections=[MemoSection(id="s1", title="Sec", content="Revenue LKR 94.80 Bn [FACT_REV_CURR].")],
        generated_at="2026-12-29T00:00:00Z",
        model_hub="demo/local-deterministic-v1",
        model_specialist="demo/local-deterministic-v1",
    )


def test_verifier_passes_accurate_claims() -> None:
    ledger = {
        "METRIC_ROE": (5.12, "%", "ROE"),
        "FACT_REV_CURR": (94.8, "LKR Bn", "Revenue"),
    }
    report = verify_memo_claims(_make_memo("ROE reached 5.12% [METRIC_ROE]."), ledger, attempt=1)
    assert report.passed is True
    assert report.mismatch_count == 0
    assert report.verified_count == 2


def test_verifier_catches_mismatch_and_unknown_id() -> None:
    ledger = {
        "METRIC_ROE": (5.12, "%", "ROE"),
        "FACT_REV_CURR": (94.8, "LKR Bn", "Revenue"),
    }
    report = verify_memo_claims(
        _make_memo("ROE reached 18.50% [METRIC_ROE] and margin 9.0% [METRIC_FAKE]."),
        ledger,
        attempt=1,
    )
    assert report.passed is False
    assert report.mismatch_count == 1
    assert report.uncited_count == 1


async def test_self_healing_loop_recovers_from_injected_error() -> None:
    result = await orchestrator.run_sync(
        ticker="JKH.N0000",
        data_mode="fixture",
        inject_error_demo=True,
        force_refresh=True,
    )
    assert len(result.verification_history) == 2
    assert result.verification_history[0].passed is False
    assert result.verification_history[0].mismatch_count >= 1
    assert result.verification_history[1].passed is True
    assert result.verification_report.passed is True
    assert result.memo.verification_attempts == 2
