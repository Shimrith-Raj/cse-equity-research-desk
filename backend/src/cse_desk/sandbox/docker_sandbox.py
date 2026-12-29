"""Optional Docker container sandbox adapter (--network=none --read-only)."""

from __future__ import annotations

import asyncio
import json
import subprocess
import time
from typing import Any

from cse_desk.sandbox.ast_guard import SandboxSecurityError, validate_python_code
from cse_desk.sandbox.base import SandboxBackend, SandboxResult


class DockerSandboxBackend(SandboxBackend):
    name = "docker"

    def _run_sync(self, code: str, payload: dict[str, Any], timeout_sec: int) -> SandboxResult:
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

        payload_json = json.dumps(payload)
        wrapped_code = (
            "import json as _cse_json\n"
            f"INPUT_DATA = _cse_json.loads({payload_json!r})\n"
            + code
        )
        cmd = [
            "docker",
            "run",
            "--rm",
            "-i",
            "--network=none",
            "--read-only",
            "--memory=256m",
            "--cpus=0.5",
            "python:3.12-slim",
            "python",
            "-I",
            "-c",
            wrapped_code,
        ]
        try:
            proc = subprocess.run(
                cmd,
                text=True,
                capture_output=True,
                timeout=timeout_sec + 5,
                check=False,
            )
        except FileNotFoundError:
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=True,
                code=code,
                stderr="Docker CLI not found. Set CSE_DESK_SANDBOX_BACKEND=local or install Docker.",
                duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
            )
        except subprocess.TimeoutExpired:
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=True,
                code=code,
                stderr=f"Docker sandbox timed out after {timeout_sec}s.",
                duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
            )

        duration_ms = round((time.perf_counter() - started) * 1000.0, 2)
        stdout = (proc.stdout or "").strip()
        stderr = (proc.stderr or "").strip()
        parsed: dict[str, Any] = {}
        if proc.returncode == 0 and stdout:
            try:
                maybe_json = json.loads(stdout.splitlines()[-1])
                if isinstance(maybe_json, dict):
                    parsed = maybe_json
            except json.JSONDecodeError:
                pass
        return SandboxResult(
            success=proc.returncode == 0,
            backend=self.name,
            ast_verified=True,
            code=code,
            stdout=stdout,
            stderr=stderr,
            duration_ms=duration_ms,
            data=parsed,
        )

    async def execute(
        self, code: str, payload: dict[str, Any], timeout_sec: int = 10
    ) -> SandboxResult:
        return await asyncio.to_thread(self._run_sync, code, payload, timeout_sec)
