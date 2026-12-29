"""Local account & provider routing manager using only documented, sanctioned paths."""

import json
import os
from pathlib import Path
from typing import Literal

from cse_desk.auth.cli_runner import resolve_cli_executable, run_cli_prompt
from cse_desk.config import settings
from cse_desk.models.auth import (
    AuthMethod,
    AuthStatusResponse,
    ConnectAccountRequest,
    ProviderAccountStatus,
    ProviderId,
    RoutingConfigRequest,
    VerifyCliResponse,
)

PROVIDER_MODELS: dict[ProviderId, list[str]] = {
    "claude": [
        "claude-cli/sonnet",
        "claude-cli/haiku",
        "anthropic/claude-sonnet-4-5",
        "anthropic/claude-haiku-4-5",
        "anthropic/claude-opus-4-1",
    ],
    "antigravity": [
        "agy-cli/default",
        "gemini-cli/default",
        "gemini/gemini-2.5-pro",
        "gemini/gemini-2.5-flash",
    ],
    "openai": [
        "openai/gpt-4o",
        "openai/gpt-4o-mini",
    ],
    "demo": [
        "demo/local-deterministic-v1",
    ],
}

LOGIN_HINTS: dict[str, str] = {
    "claude": "Run `claude` in your terminal to complete Claude browser sign-in, then click Test Login.",
    "agy": "Run `agy` in your terminal to complete Antigravity Google sign-in, then click Test Login.",
    "gemini": "Run `gemini` in your terminal to complete Google sign-in, then click Test Login.",
}


class AuthManager:
    """Manages subscription CLI sessions, user-supplied API keys, and tiered model routing."""

    def __init__(self, session_path: Path | None = None) -> None:
        self._session_path = session_path or Path(settings.session_file)
        self._api_keys: dict[str, str] = {}
        self._auth_methods: dict[str, AuthMethod] = {}
        self._cli_binaries: dict[str, str] = {}
        self._labels: dict[str, str] = {}
        self._llm_mode: Literal["demo", "live"] = settings.llm_mode
        self._hub_model: str = settings.hub_model
        self._specialist_model: str = settings.specialist_model
        self._load_session()

    def _load_session(self) -> None:
        if not self._session_path.exists():
            return
        try:
            data = json.loads(self._session_path.read_text(encoding="utf-8"))
            self._api_keys = dict(data.get("api_keys", {}))
            self._auth_methods = dict(data.get("auth_methods", {}))
            self._cli_binaries = dict(data.get("cli_binaries", {}))
            self._labels = dict(data.get("labels", {}))
            if data.get("llm_mode") in ("demo", "live"):
                self._llm_mode = data["llm_mode"]
            if data.get("hub_model"):
                self._hub_model = str(data["hub_model"])
            if data.get("specialist_model"):
                self._specialist_model = str(data["specialist_model"])
        except Exception:
            pass

    def _save_session(self) -> None:
        payload = {
            "api_keys": self._api_keys,
            "auth_methods": self._auth_methods,
            "cli_binaries": self._cli_binaries,
            "labels": self._labels,
            "llm_mode": self._llm_mode,
            "hub_model": self._hub_model,
            "specialist_model": self._specialist_model,
        }
        try:
            self._session_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        except Exception:
            pass

    @property
    def llm_mode(self) -> Literal["demo", "live"]:
        return self._llm_mode

    @property
    def hub_model(self) -> str:
        return self._hub_model

    @property
    def specialist_model(self) -> str:
        return self._specialist_model

    def get_api_key(self, provider: ProviderId) -> str | None:
        if provider == "claude":
            return self._api_keys.get("claude") or os.getenv("ANTHROPIC_API_KEY") or None
        if provider == "antigravity":
            return self._api_keys.get("antigravity") or os.getenv("GEMINI_API_KEY") or None
        if provider == "openai":
            return self._api_keys.get("openai") or os.getenv("OPENAI_API_KEY") or None
        return None

    def provider_for_model(self, model: str) -> ProviderId:
        lower = model.lower()
        if lower.startswith("demo/"):
            return "demo"
        if "claude" in lower or lower.startswith("anthropic/"):
            return "claude"
        if (
            "gemini" in lower
            or "google" in lower
            or "antigravity" in lower
            or lower.startswith("agy-cli/")
        ):
            return "antigravity"
        if "gpt" in lower or lower.startswith("openai/"):
            return "openai"
        return "demo"

    def _role_for(self, provider: ProviderId) -> Literal["hub", "specialist", "both", "none"]:
        if self._llm_mode == "demo":
            return "both" if provider == "demo" else "none"
        hub_p = self.provider_for_model(self._hub_model)
        spec_p = self.provider_for_model(self._specialist_model)
        if hub_p == provider and spec_p == provider:
            return "both"
        if hub_p == provider:
            return "hub"
        if spec_p == provider:
            return "specialist"
        return "none"

    def _mask_key(self, key: str | None) -> str:
        if not key:
            return ""
        if len(key) <= 8:
            return "Key configured"
        return f"{key[:4]}…{key[-4:]}"

    def _available_clis(self, provider: ProviderId) -> list[str]:
        if provider == "claude":
            return ["claude"] if resolve_cli_executable("claude") else []
        if provider == "antigravity":
            found: list[str] = []
            if resolve_cli_executable("agy"):
                found.append("agy")
            if resolve_cli_executable("gemini"):
                found.append("gemini")
            return found
        return []

    def get_status(self) -> AuthStatusResponse:
        claude_clis = self._available_clis("claude")
        agy_clis = self._available_clis("antigravity")

        claude_key = self.get_api_key("claude")
        agy_key = self.get_api_key("antigravity")
        openai_key = self.get_api_key("openai")

        claude_cli_active = (
            self._auth_methods.get("claude") == "cli_session" and bool(claude_clis)
        )
        agy_cli_active = (
            self._auth_methods.get("antigravity") == "cli_session"
            and bool(agy_clis)
        )

        claude_connected = claude_cli_active or bool(claude_key)
        agy_connected = agy_cli_active or bool(agy_key)

        claude_bin = self._cli_binaries.get("claude") or (claude_clis[0] if claude_clis else None)
        agy_bin = self._cli_binaries.get("antigravity") or (agy_clis[0] if agy_clis else None)

        providers = [
            ProviderAccountStatus(
                provider="claude",
                display_name="Claude (Anthropic)",
                connected=claude_connected,
                auth_method="cli_session" if claude_cli_active else "api_key",
                cli_detected=bool(claude_clis),
                cli_name=claude_bin,
                cli_binary=claude_bin if claude_cli_active else None,
                available_cli_binaries=claude_clis,
                account_label=self._labels.get("claude")
                or (
                    "Connected via Claude Subscription (CLI)"
                    if claude_cli_active
                    else (
                        self._mask_key(claude_key)
                        if claude_key
                        else (
                            "Claude CLI ready — click Sign In with Subscription"
                            if claude_clis
                            else "Not connected"
                        )
                    )
                ),
                available_models=PROVIDER_MODELS["claude"],
                active_role=self._role_for("claude"),
            ),
            ProviderAccountStatus(
                provider="antigravity",
                display_name="Antigravity / Google (Gemini)",
                connected=agy_connected,
                auth_method="cli_session" if agy_cli_active else "api_key",
                cli_detected=bool(agy_clis),
                cli_name=agy_bin,
                cli_binary=agy_bin if agy_cli_active else None,
                available_cli_binaries=agy_clis,
                account_label=self._labels.get("antigravity")
                or (
                    f"Connected via {'Antigravity' if agy_bin == 'agy' else 'Gemini'} Subscription (`{agy_bin}`)"
                    if agy_cli_active
                    else (
                        self._mask_key(agy_key)
                        if agy_key
                        else (
                            f"Detected CLIs: {', '.join(agy_clis)} — click to use subscription"
                            if agy_clis
                            else "Not connected"
                        )
                    )
                ),
                available_models=PROVIDER_MODELS["antigravity"],
                active_role=self._role_for("antigravity"),
            ),
            ProviderAccountStatus(
                provider="openai",
                display_name="OpenAI",
                connected=bool(openai_key),
                auth_method="api_key",
                cli_detected=False,
                account_label=self._labels.get("openai")
                or (self._mask_key(openai_key) if openai_key else "Not connected"),
                available_models=PROVIDER_MODELS["openai"],
                active_role=self._role_for("openai"),
            ),
            ProviderAccountStatus(
                provider="demo",
                display_name="Zero-Key Local Demo",
                connected=True,
                auth_method="local",
                cli_detected=True,
                cli_name="local",
                account_label="Always available · Real AST sandbox & Math Verifier ($0)",
                available_models=PROVIDER_MODELS["demo"],
                active_role=self._role_for("demo"),
            ),
        ]

        return AuthStatusResponse(
            llm_mode=self._llm_mode,
            hub_model=self._hub_model,
            specialist_model=self._specialist_model,
            providers=providers,
        )

    def connect(self, req: ConnectAccountRequest) -> AuthStatusResponse:
        if req.provider == "demo":
            self._llm_mode = "demo"
            self._save_session()
            return self.get_status()

        if req.auth_method == "cli_session":
            available = self._available_clis(req.provider)
            if not available:
                raise ValueError(
                    f"No supported CLI found on PATH for {req.provider}. Install the official CLI first."
                )
            chosen = req.cli_binary if req.cli_binary in available else available[0]
            self._auth_methods[req.provider] = "cli_session"
            self._cli_binaries[req.provider] = chosen
            self._llm_mode = "live"
            if req.provider == "claude":
                self._hub_model = "claude-cli/sonnet"
                self._specialist_model = "claude-cli/haiku"
                self._labels["claude"] = req.account_label.strip() or "Claude Subscription (CLI)"
            elif req.provider == "antigravity":
                if chosen == "agy":
                    self._hub_model = "agy-cli/default"
                    self._specialist_model = "agy-cli/default"
                    self._labels["antigravity"] = (
                        req.account_label.strip() or "Antigravity Subscription (`agy`)"
                    )
                else:
                    self._hub_model = "gemini-cli/default"
                    self._specialist_model = "gemini-cli/default"
                    self._labels["antigravity"] = (
                        req.account_label.strip() or "Google Gemini Subscription (`gemini`)"
                    )
            self._save_session()
            return self.get_status()

        if req.api_key.strip():
            self._api_keys[req.provider] = req.api_key.strip()
            self._auth_methods[req.provider] = "api_key"
            env_map = {
                "claude": "ANTHROPIC_API_KEY",
                "antigravity": "GEMINI_API_KEY",
                "openai": "OPENAI_API_KEY",
            }
            os.environ[env_map[req.provider]] = req.api_key.strip()
            self._llm_mode = "live"
            if req.provider == "claude":
                self._hub_model = "anthropic/claude-sonnet-4-5"
                self._specialist_model = "anthropic/claude-haiku-4-5"
            elif req.provider == "antigravity":
                self._hub_model = "gemini/gemini-2.5-pro"
                self._specialist_model = "gemini/gemini-2.5-flash"
            elif req.provider == "openai":
                self._hub_model = "openai/gpt-4o"
                self._specialist_model = "openai/gpt-4o-mini"

        if req.account_label.strip():
            self._labels[req.provider] = req.account_label.strip()

        self._save_session()
        return self.get_status()

    def disconnect(self, provider: ProviderId) -> AuthStatusResponse:
        if provider == "demo":
            return self.get_status()
        self._api_keys.pop(provider, None)
        self._auth_methods.pop(provider, None)
        self._cli_binaries.pop(provider, None)
        self._labels.pop(provider, None)
        if self._llm_mode == "live":
            active_hub = self.provider_for_model(self._hub_model)
            active_spec = self.provider_for_model(self._specialist_model)
            if active_hub == provider or active_spec == provider:
                any_api = any(self.get_api_key(p) for p in ("claude", "antigravity", "openai"))
                any_cli = bool(self._auth_methods)
                if not any_api and not any_cli:
                    self._llm_mode = "demo"
        self._save_session()
        return self.get_status()

    def update_routing(self, req: RoutingConfigRequest) -> AuthStatusResponse:
        if req.llm_mode is not None:
            self._llm_mode = req.llm_mode
        if req.hub_model is not None:
            self._hub_model = req.hub_model
        if req.specialist_model is not None:
            self._specialist_model = req.specialist_model
        self._save_session()
        return self.get_status()

    async def verify_cli_session(
        self, provider: ProviderId, cli_binary: str | None = None
    ) -> VerifyCliResponse:
        available = self._available_clis(provider)
        if not available:
            return VerifyCliResponse(
                ok=False,
                cli_binary=cli_binary or provider,
                message=f"No CLI binary found for {provider}.",
            )
        chosen = cli_binary if cli_binary in available else available[0]
        ok, stdout, detail = await run_cli_prompt(
            binary=chosen,
            prompt="Reply with only: OK",
            model_hint="haiku" if chosen == "claude" else None,
            timeout_sec=25,
        )
        if ok:
            return VerifyCliResponse(
                ok=True,
                cli_binary=chosen,
                message=f"Signed in & responsive via `{chosen}` ({stdout[:40]}).",
            )
        hint = LOGIN_HINTS.get(chosen, "")
        return VerifyCliResponse(
            ok=False,
            cli_binary=chosen,
            message=f"`{chosen}` check failed: {detail[:180]}. {hint}".strip(),
        )


auth_manager = AuthManager()
