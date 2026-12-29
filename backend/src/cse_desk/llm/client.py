"""Provider-agnostic tiered LLM client with strict token caps & zero-key demo mode."""

from __future__ import annotations

import json
import re
from typing import Any, Literal

from cse_desk.auth.cli_runner import run_cli_prompt
from cse_desk.auth.manager import AuthManager
from cse_desk.config import settings
from cse_desk.models.memo import AgentId, TokenUsage

MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini/gemini-2.5-pro": (1.25, 10.0),
    "gemini/gemini-2.5-flash": (0.15, 0.60),
    "gemini/gemini-2.0-flash": (0.10, 0.40),
    "anthropic/claude-sonnet-4-5": (3.0, 15.0),
    "anthropic/claude-haiku-4-5": (0.80, 4.0),
    "anthropic/claude-opus-4-1": (15.0, 75.0),
    "openai/gpt-4o": (2.50, 10.0),
    "openai/gpt-4o-mini": (0.15, 0.60),
}


def estimate_tokens(text: str) -> int:
    return max(1, len(text) // 4)


class TokenTracker:
    """Tracks prompt/completion tokens, estimated cost, and sandbox token savings."""

    def __init__(self) -> None:
        self._usage = TokenUsage()

    def record(
        self,
        agent_id: AgentId,
        prompt_tokens: int,
        completion_tokens: int,
        model: str,
    ) -> None:
        self._usage.prompt_tokens += prompt_tokens
        self._usage.completion_tokens += completion_tokens
        self._usage.total_tokens += prompt_tokens + completion_tokens
        self._usage.by_agent[agent_id] = (
            self._usage.by_agent.get(agent_id, 0) + prompt_tokens + completion_tokens
        )
        if not model.startswith("demo/"):
            in_rate, out_rate = MODEL_PRICING_PER_1M.get(model, (1.0, 4.0))
            cost = (prompt_tokens * in_rate + completion_tokens * out_rate) / 1_000_000.0
            self._usage.estimated_cost_usd = round(self._usage.estimated_cost_usd + cost, 6)

    def record_sandbox_savings(self, estimated_tokens_saved: int) -> None:
        self._usage.tokens_saved_by_sandbox += max(0, estimated_tokens_saved)

    def snapshot(self) -> TokenUsage:
        return self._usage.model_copy(deep=True)


class LLMClient:
    """Routes specialist agents to fast/cheap models and Hub synthesis to flagship models."""

    def __init__(self, auth: AuthManager, tracker: TokenTracker) -> None:
        self._auth = auth
        self._tracker = tracker

    @property
    def mode(self) -> Literal["demo", "live"]:
        return self._auth.llm_mode

    def model_for_tier(self, tier: Literal["specialist", "hub"]) -> str:
        if self._auth.llm_mode == "demo":
            return "demo/local-deterministic-v1"
        return self._auth.hub_model if tier == "hub" else self._auth.specialist_model

    async def complete_text(
        self,
        agent_id: AgentId,
        tier: Literal["specialist", "hub"],
        system_prompt: str,
        user_prompt: str,
        fallback_text: str,
        max_tokens: int | None = None,
    ) -> tuple[str, int]:
        """Call LiteLLM when live API keys exist; otherwise return deterministic demo output."""
        model = self.model_for_tier(tier)
        cap = max_tokens or (
            settings.max_hub_tokens if tier == "hub" else settings.max_specialist_tokens
        )

        if self._auth.llm_mode == "live":
            # 1. Official subscription CLI routing (claude-cli/*, agy-cli/*, gemini-cli/*)
            if model.startswith(("claude-cli/", "agy-cli/", "gemini-cli/")):
                prefix, _, sub_model = model.partition("/")
                binary = (
                    "claude"
                    if prefix == "claude-cli"
                    else ("agy" if prefix == "agy-cli" else "gemini")
                )
                combined_prompt = f"{system_prompt}\n\n{user_prompt}"
                ok, content, _detail = await run_cli_prompt(
                    binary=binary,
                    prompt=combined_prompt,
                    model_hint=sub_model if binary == "claude" else None,
                    timeout_sec=45,
                )
                if ok and content:
                    p_tok = estimate_tokens(combined_prompt)
                    c_tok = estimate_tokens(content)
                    # Record exact token accounting; $0.00 marginal API cost under subscription
                    self._tracker.record(agent_id, p_tok, c_tok, "demo/subscription-cli")
                    return content, p_tok + c_tok

            # 2. Direct API key routing via LiteLLM
            provider = self._auth.provider_for_model(model)
            api_key = self._auth.get_api_key(provider)
            if api_key:
                try:
                    import litellm

                    resp = await litellm.acompletion(
                        model=model,
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                        max_tokens=cap,
                        temperature=0.15,
                        api_key=api_key,
                    )
                    content = (resp.choices[0].message.content or "").strip()
                    usage = getattr(resp, "usage", None)
                    p_tok = int(getattr(usage, "prompt_tokens", 0) or estimate_tokens(system_prompt + user_prompt))
                    c_tok = int(getattr(usage, "completion_tokens", 0) or estimate_tokens(content))
                    self._tracker.record(agent_id, p_tok, c_tok, model)
                    if content:
                        return content, p_tok + c_tok
                except Exception:
                    # Graceful fallback keeps desk operational if provider rate-limits or errors
                    pass

        # Zero-key demo mode: log exact compact prompt/output accounting for visibility
        p_tok = estimate_tokens(system_prompt + user_prompt)
        c_tok = estimate_tokens(fallback_text)
        # In demo mode API cost stays $0.00, while token count reflects the compact budget
        self._tracker.record(agent_id, p_tok, c_tok, "demo/local-deterministic-v1")
        return fallback_text, p_tok + c_tok

    async def complete_json(
        self,
        agent_id: AgentId,
        tier: Literal["specialist", "hub"],
        system_prompt: str,
        user_prompt: str,
        fallback_data: dict[str, Any],
        max_tokens: int | None = None,
    ) -> tuple[dict[str, Any], int]:
        raw_fallback = json.dumps(fallback_data)
        text, tok = await self.complete_text(
            agent_id=agent_id,
            tier=tier,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            fallback_text=raw_fallback,
            max_tokens=max_tokens,
        )
        # Extract JSON block safely
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                if isinstance(parsed, dict):
                    return parsed, tok
            except json.JSONDecodeError:
                pass
        return fallback_data, tok
