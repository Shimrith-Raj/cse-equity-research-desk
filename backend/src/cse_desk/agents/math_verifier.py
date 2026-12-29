"""Agent 10: Math Verifier (0 LLM tokens) — deterministic zero-hallucination numeric claim auditor."""

from __future__ import annotations

import re
import time

from cse_desk.agents.base import RunContext, utc_now_iso
from cse_desk.models.ledger import NumericClaimAudit, VerificationReport
from cse_desk.models.memo import EquityResearchMemo, PipelineEvent

# Matches: numeric literal immediately before [FACT_*] or [METRIC_*] (optional unit suffix)
CLAIM_PATTERN = re.compile(
    r"([+-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:%|x|bps|Bn|Mn|pts|LKR)?\s*\[(FACT_[A-Z0-9_]+|METRIC_[A-Z0-9_]+)\]"
)


def verify_memo_claims(
    memo: EquityResearchMemo,
    ledger: dict[str, tuple[float, str, str]],
    attempt: int = 1,
    rel_tol_pct: float = 0.5,
    abs_tol: float = 0.05,
) -> VerificationReport:
    """Deterministically verify every inline [FACT_*] / [METRIC_*] claim against the ledgers."""
    full_text = "\n".join([memo.thesis, *(s.content for s in memo.sections)])
    claims: list[NumericClaimAudit] = []
    errors: list[str] = []

    for match in CLAIM_PATTERN.finditer(full_text):
        raw_num = match.group(1).replace(",", "")
        cited_id = match.group(2)
        raw_span = match.group(0)

        try:
            parsed = float(raw_num)
        except ValueError:
            claims.append(
                NumericClaimAudit(
                    raw_text=raw_span,
                    cited_id=cited_id,
                    status="uncited",
                    note="Could not parse numeric literal.",
                )
            )
            errors.append(f"Unparseable claim: {raw_span}")
            continue

        if cited_id not in ledger:
            claims.append(
                NumericClaimAudit(
                    raw_text=raw_span,
                    parsed_value=parsed,
                    cited_id=cited_id,
                    status="uncited",
                    note=f"Citation ID '{cited_id}' not found in FactLedger/MetricLedger.",
                )
            )
            errors.append(f"Unknown citation ID {cited_id} in '{raw_span}'")
            continue

        expected, unit, label = ledger[cited_id]
        abs_diff = abs(parsed - expected)
        rel_err = (abs_diff / max(abs(expected), 1e-6)) * 100.0

        if abs_diff <= abs_tol or rel_err <= rel_tol_pct:
            claims.append(
                NumericClaimAudit(
                    raw_text=raw_span,
                    parsed_value=parsed,
                    cited_id=cited_id,
                    expected_value=expected,
                    relative_error_pct=round(rel_err, 4),
                    status="verified",
                    note=f"{label}: expected {expected} {unit}",
                )
            )
        else:
            claims.append(
                NumericClaimAudit(
                    raw_text=raw_span,
                    parsed_value=parsed,
                    cited_id=cited_id,
                    expected_value=expected,
                    relative_error_pct=round(rel_err, 2),
                    status="mismatch",
                    note=f"{label}: got {parsed}, expected {expected} {unit}",
                )
            )
            errors.append(
                f"{cited_id} mismatch: memo wrote {parsed}, ledger expects {expected} {unit} ({rel_err:.2f}% err)"
            )

    total = len(claims)
    verified_count = sum(1 for c in claims if c.status == "verified")
    mismatch_count = sum(1 for c in claims if c.status == "mismatch")
    uncited_count = sum(1 for c in claims if c.status == "uncited")
    pass_rate = round((verified_count / total) * 100.0, 1) if total > 0 else 0.0
    passed = total > 0 and mismatch_count == 0 and uncited_count == 0

    return VerificationReport(
        passed=passed,
        pass_rate_pct=pass_rate,
        attempt=attempt,
        total_claims=total,
        verified_count=verified_count,
        mismatch_count=mismatch_count,
        uncited_count=uncited_count,
        claims=claims,
        errors=errors,
    )


async def run_math_verifier(
    ctx: RunContext,
    memo: EquityResearchMemo,
    attempt: int,
) -> VerificationReport:
    started = time.perf_counter()
    await ctx.set_status("math_verifier", "running", f"Auditing every inline citation (attempt #{attempt})...")

    report = verify_memo_claims(memo, ctx.ledger_value_map(), attempt=attempt)
    ctx.verification_history.append(report)
    ctx.tracker.record_sandbox_savings(900)

    await ctx.emit_cb(
        PipelineEvent(
            event_type="verification_attempt",
            run_id=ctx.run_id,
            timestamp=utc_now_iso(),
            agent_id="math_verifier",
            status="verified" if report.passed else "retrying",
            summary=(
                f"Attempt #{attempt}: {report.verified_count}/{report.total_claims} claims verified "
                f"({report.pass_rate_pct:.1f}%)"
            ),
            payload=report.model_dump(),
        )
    )

    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    if report.passed:
        await ctx.set_status(
            "math_verifier",
            "verified",
            f"100% PASS — {report.verified_count}/{report.total_claims} numeric claims verified.",
            latency_ms=latency_ms,
        )
        await ctx.set_status("memo_synthesizer", "verified", f"Final memo approved on attempt #{attempt}.")
        await ctx.send_message(
            "math_verifier",
            "memo_synthesizer",
            "audit_feedback",
            f"APPROVED: {report.verified_count}/{report.total_claims} claims verified (0 errors)",
            "Zero-hallucination gate passed.",
            tokens_used=0,
        )
    else:
        await ctx.set_status(
            "math_verifier",
            "retrying",
            f"CAUGHT {report.mismatch_count} mismatch(es) on attempt #{attempt} — triggering self-heal rewrite!",
            latency_ms=latency_ms,
        )
        await ctx.send_message(
            "math_verifier",
            "memo_synthesizer",
            "audit_feedback",
            f"REJECTED attempt #{attempt}: {report.errors[0]}",
            "; ".join(report.errors),
            tokens_used=0,
        )

    await ctx.emit_tokens()
    return report
