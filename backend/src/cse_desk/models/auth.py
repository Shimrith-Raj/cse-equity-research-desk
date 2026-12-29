from typing import Literal

from pydantic import BaseModel, Field

ProviderId = Literal["claude", "antigravity", "openai", "demo"]
ActiveRole = Literal["hub", "specialist", "both", "none"]
AuthMethod = Literal["api_key", "cli_session", "oauth", "local"]


class ProviderAccountStatus(BaseModel):
    provider: ProviderId
    display_name: str
    connected: bool
    auth_method: AuthMethod
    cli_detected: bool = False
    cli_name: str | None = None
    cli_binary: str | None = None
    available_cli_binaries: list[str] = Field(default_factory=list)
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
    auth_method: AuthMethod = "api_key"
    cli_binary: str | None = None
    api_key: str = ""
    account_label: str = ""


class VerifyCliRequest(BaseModel):
    provider: ProviderId
    cli_binary: str | None = None


class VerifyCliResponse(BaseModel):
    ok: bool
    cli_binary: str
    message: str


class RoutingConfigRequest(BaseModel):
    llm_mode: Literal["demo", "live"] | None = None
    hub_model: str | None = Field(default=None, min_length=1)
    specialist_model: str | None = Field(default=None, min_length=1)
