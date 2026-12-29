"""Optional E2B cloud microVM sandbox adapter."""

from __future__ import annotations

import json
import os
import time
from typing import Any

from cse_desk.sandbox.ast_guard import SandboxSecurityError, validate_python_code
from cse_desk.sandbox.base import SandboxBackend, SandboxResult


class E2BSandboxBackend(SandboxBackend):
    name = "e2b"

    async def execute(
        self, code: str, payload: dict[str, Any], timeout_sec: int = 10
    ) -> SandboxResult:
        started = time.perf_counter()
        try:
            validate_python_code(code)
        except SandboxSecurityError as exc:
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=False,
                code=code,
                stderr=str(exc),
                duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
            )

        if not os.getenv("E2B_API_KEY"):
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=True,
                code=code,
                stderr="E2B_API_KEY is not set. Set E2B_API_KEY or use CSE_DESK_SANDBOX_BACKEND=local.",
                duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
            )

        try:
            from e2b_code_interpreter import Sandbox  # type: ignore[import-not-found]

            with Sandbox(timeout=timeout_sec) as sbx:
                payload_json = json.dumps(payload)
                wrapped = (
                    "import json as _cse_json\n"
                    f"INPUT_DATA = _cse_json.loads({payload_json!r})\n"
                    + code
                )
                execution = sbx.run_code(wrapped)
                stdout = "\n".join(execution.logs.stdout or []).strip()
                stderr = "\n".join(execution.logs.stderr or []).strip()
                parsed: dict[str, Any] = {}
                if stdout:
                    try:
                        maybe_json = json.loads(stdout.splitlines()[-1])
                        if isinstance(maybe_json, dict):
                            parsed = maybe_json
                    except json.JSONDecodeError:
                        pass
                return SandboxResult(
                    success=not execution.error,
                    backend=self.name,
                    ast_verified=True,
                    code=code,
                    stdout=stdout,
                    stderr=str(execution.error) if execution.error else stderr,
                    duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
                    data=parsed,
                )
        except ImportError:
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=True,
                code=code,
                stderr="e2b-code-interpreter is not installed. Run `uv sync --extra e2b`.",
                duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
            )
