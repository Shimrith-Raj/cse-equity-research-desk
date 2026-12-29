"""Agent 3: News Sentiment (Specialist Tier, <=250 tokens) — disclosure & headline tone."""

from __future__ import annotations

import time

from cse_desk.agents.base import RunContext
from cse_desk.data.repository import data_repository


async def run_news_sentiment(ctx: RunContext) -> None:
    started = time.perf_counter()
    await ctx.set_status("news_sentiment", "running", "Scoring CSE disclosures & local news headlines...")

    dataset = ctx.dataset or await data_repository.get_company_dataset(ctx.ticker, data_mode=ctx.data_mode)
    tones = [n.preliminary_tone for n in dataset.news]
    avg_tone = round(sum(tones) / len(tones), 2) if tones else 0.0

    headlines_blob = "; ".join(f"{n.source}: {n.headline} (tone={n.preliminary_tone:+.2f})" for n in dataset.news)
    disc_blob = "; ".join(d.title for d in dataset.disclosures)

    label = "Constructive" if avg_tone >= 0.25 else ("Cautious" if avg_tone <= -0.15 else "Balanced")
    fallback_json = {
        "score": avg_tone,
        "label": label,
        "summary": (
            f"{label} headline balance ({avg_tone:+.2f}) across {len(dataset.news)} local reports "
            f"and {len(dataset.disclosures)} CSE disclosures. Key catalysts: "
            f"{dataset.news[0].headline if dataset.news else 'steady operational updates'}."
        ),
    }

    parsed, tok = await ctx.llm.complete_json(
        agent_id="news_sentiment",
        tier="specialist",
        system_prompt=(
            "You are a concise CSE news sentiment analyst. Reply ONLY with JSON: "
            '{"score": float (-1 to 1), "label": str, "summary": str (<=35 words)}.'
        ),
        user_prompt=f"Ticker: {ctx.ticker}. News: {headlines_blob}. Disclosures: {disc_blob}.",
        fallback_data=fallback_json,
        max_tokens=220,
    )

    score = max(-1.0, min(1.0, float(parsed.get("score", avg_tone))))
    ctx.sentiment_score = round(score, 2)
    ctx.sentiment_summary = str(parsed.get("summary", fallback_json["summary"]))

    latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
    await ctx.set_status("news_sentiment", "verified", f"Sentiment {score:+.2f} ({label})", latency_ms=latency_ms)

    await ctx.send_message(
        "news_sentiment",
        "trajectory_simulator",
        "analysis",
        f"Supplied sentiment drift adjustment ({score:+.2f})",
        ctx.sentiment_summary,
        tokens_used=tok,
    )
    await ctx.send_message(
        "news_sentiment",
        "memo_synthesizer",
        "analysis",
        f"News tone scored {score:+.2f} ({label}) across {len(dataset.news)} items",
        headlines_blob[:180],
        tokens_used=tok,
    )
    await ctx.emit_tokens()
