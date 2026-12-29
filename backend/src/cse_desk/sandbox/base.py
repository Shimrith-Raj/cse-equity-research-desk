"""Abstract base contract and factory for pluggable Python code sandboxes."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from pydantic import BaseModel, Field


class SandboxResult(BaseModel):
    success: bool
    backend: str
    ast_verified: bool = True
    code: str
    stdout: str = ""
    stderr: str = ""
    duration_ms: float = 0.0
    data: dict[str, Any] = Field(default_factory=dict)


class SandboxBackend(ABC):
    name: str

    @abstractmethod
    async def execute(
        self, code: str, payload: dict[str, Any], timeout_sec: int = 10
    ) -> SandboxResult:
        """Execute validated Python code with JSON input on stdin and JSON output on stdout."""


def get_sandbox_backend(backend_name: str = "local") -> SandboxBackend:
    name = backend_name.lower().strip()
    if name == "docker":
        from cse_desk.sandbox.docker_sandbox import DockerSandboxBackend

        return DockerSandboxBackend()
    if name == "e2b":
        from cse_desk.sandbox.e2b_sandbox import E2BSandboxBackend

        return E2BSandboxBackend()
    from cse_desk.sandbox.local_subprocess import LocalSubprocessSandbox

    return LocalSubprocessSandbox()
