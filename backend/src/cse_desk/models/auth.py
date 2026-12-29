from typing import Literal

from pydantic import BaseModel, Field

ProviderId = Literal["claude", "antigravity", "openai", "demo"]
ActiveRole = Literal["hub", "specialist", "both", "none"]


class ProviderAccountStatus(BaseModel):
    provider: ProviderId
    display_name: str
    connected: bool
    auth_method: Literal["api_key", "cli_session", "oauth", "local"]
    cli_detected: bool = False
    cli_name: str | None = None
    account_label: str = ""
    available_models: list[str] = Field(default_factory=list)
    active_role: ActiveRole = "none"


class AuthStatusResponse(BaseModel):
    llm_mode: Literal["demo", "live"]
    hub_model: str
    specialist_model: str
    providers: list[ProviderAccountStatus]


class ConnectAccountRequest(BaseModel):
    provider: ProviderId
    api_key: str = ""
    account_label: str = ""
    use_cli_note: bool = False


class RoutingConfigRequest(BaseModel):
    llm_mode: Literal["demo", "live"] | None = None
    hub_model: str | None = Field(default=None, min_length=1)
    specialist_model: str | None = Field(default=None, min_length=1)
