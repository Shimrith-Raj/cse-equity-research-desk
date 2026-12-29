"""Local account & provider routing manager using only documented, sanctioned paths."""

import json
import os
import shutil
from pathlib import Path
from typing import Literal

from cse_desk.config import settings
from cse_desk.models.auth import (
    AuthStatusResponse,
    ConnectAccountRequest,
    ProviderAccountStatus,
    ProviderId,
    RoutingConfigRequest,
)

PROVIDER_MODELS: dict[ProviderId, list[str]] = {
    "claude": [
        "anthropic/claude-sonnet-4-5",
        "anthropic/claude-haiku-4-5",
        "anthropic/claude-opus-4-1",
    ],
    "antigravity": [
        "gemini/gemini-2.5-pro",
        "gemini/gemini-2.5-flash",
        "gemini/gemini-2.0-flash",
    ],
    "openai": [
        "openai/gpt-4o",
        "openai/gpt-4o-mini",
    ],
    "demo": [
        "demo/local-deterministic-v1",
    ],
}


class AuthManager:
    """Manages local user-supplied API keys, CLI availability detection, and model routing."""

    def __init__(self, session_path: Path | None = None) -> None:
        self._session_path = session_path or Path(settings.session_file)
        self._api_keys: dict[str, str] = {}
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
            self._labels = dict(data.get("labels", {}))
            if data.get("llm_mode") in ("demo", "live"):
                self._llm_mode = data["llm_mode"]
            if data.get("hub_model"):
                self._hub_model = str(data["hub_model"])
            if data.get("specialist_model"):
                self._specialist_model = str(data["specialist_model"])
        except Exception:
            # Ignore corrupt local session file cleanly
            pass

    def _save_session(self) -> None:
        payload = {
            "api_keys": self._api_keys,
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
        if "gemini" in lower or "google" in lower or "antigravity" in lower:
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

    def get_status(self) -> AuthStatusResponse:
        claude_cli = shutil.which("claude") is not None
        agy_cli = shutil.which("agy") is not None
        gcloud_cli = shutil.which("gcloud") is not None

        claude_key = self.get_api_key("claude")
        agy_key = self.get_api_key("antigravity")
        openai_key = self.get_api_key("openai")

        providers = [
            ProviderAccountStatus(
                provider="claude",
                display_name="Claude (Anthropic)",
                connected=bool(claude_key),
                auth_method="api_key" if claude_key else ("cli_session" if claude_cli else "api_key"),
                cli_detected=claude_cli,
                cli_name="claude" if claude_cli else None,
                account_label=self._labels.get("claude")
                or (self._mask_key(claude_key) if claude_key else ("Claude CLI detected (enter API key for live HTTP)" if claude_cli else "Not connected")),
                available_models=PROVIDER_MODELS["claude"],
                active_role=self._role_for("claude"),
            ),
            ProviderAccountStatus(
                provider="antigravity",
                display_name="Antigravity / Google (Gemini)",
                connected=bool(agy_key),
                auth_method="api_key" if agy_key else ("cli_session" if (agy_cli or gcloud_cli) else "api_key"),
                cli_detected=agy_cli or gcloud_cli,
                cli_name="agy" if agy_cli else ("gcloud" if gcloud_cli else None),
                account_label=self._labels.get("antigravity")
                or (self._mask_key(agy_key) if agy_key else ("Antigravity/Google CLI detected (enter GEMINI_API_KEY)" if (agy_cli or gcloud_cli) else "Not connected")),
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

        if req.api_key.strip():
            self._api_keys[req.provider] = req.api_key.strip()
            env_map = {
                "claude": "ANTHROPIC_API_KEY",
                "antigravity": "GEMINI_API_KEY",
                "openai": "OPENAI_API_KEY",
            }
            os.environ[env_map[req.provider]] = req.api_key.strip()
            self._llm_mode = "live"
            # Auto-route to newly connected provider if current models are demo or unconfigured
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
        self._labels.pop(provider, None)
        # If disconnected provider was active in live mode and no other key remains, fall back to demo
        if self._llm_mode == "live":
            active_hub = self.provider_for_model(self._hub_model)
            active_spec = self.provider_for_model(self._specialist_model)
            if active_hub == provider or active_spec == provider:
                if not any(self.get_api_key(p) for p in ("claude", "antigravity", "openai")):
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


auth_manager = AuthManager()
