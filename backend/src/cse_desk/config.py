from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CSE_DESK_",
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    llm_mode: Literal["demo", "live"] = "demo"
    hub_model: str = "gemini/gemini-2.5-pro"
    specialist_model: str = "gemini/gemini-2.5-flash"
    data_mode: Literal["hybrid", "live", "fixture"] = "hybrid"
    sandbox_backend: Literal["local", "docker", "e2b"] = "local"
    sandbox_timeout_sec: int = 10
    max_specialist_tokens: int = 300
    max_hub_tokens: int = 1400
    max_verification_retries: int = 2
    session_file: str = ".cse_desk_session.json"
    runs_dir: str = ".runs"
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]


settings = Settings()
