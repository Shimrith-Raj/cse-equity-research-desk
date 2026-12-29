"""Zero-config hardened local subprocess sandbox using AST guard + isolated Python."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from cse_desk.sandbox.ast_guard import SandboxSecurityError, validate_python_code
from cse_desk.sandbox.base import SandboxBackend, SandboxResult


class LocalSubprocessSandbox(SandboxBackend):
    name = "local"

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

        with tempfile.TemporaryDirectory(prefix="cse_sandbox_") as tmpdir:
            script_path = Path(tmpdir) / "task.py"
            payload_json = json.dumps(payload)
            wrapped_code = (
                "import json as _cse_json\n"
                f"INPUT_DATA = _cse_json.loads({payload_json!r})\n"
                + code
            )
            script_path.write_text(wrapped_code, encoding="utf-8")

            # Minimal clean environment; no API keys or secrets passed into sandbox
            safe_env: dict[str, str] = {"PYTHONIOENCODING": "utf-8"}
            for key in ("SYSTEMROOT", "WINDIR", "TEMP", "TMP"):
                if key in os.environ:
                    safe_env[key] = os.environ[key]

            try:
                proc = subprocess.run(
                    [sys.executable, "-I", "-S", str(script_path)],
                    text=True,
                    capture_output=True,
                    cwd=tmpdir,
                    env=safe_env,
                    timeout=timeout_sec,
                    check=False,
                )
            except subprocess.TimeoutExpired:
                return SandboxResult(
                    success=False,
                    backend=self.name,
                    ast_verified=True,
                    code=code,
                    stderr=f"Execution timed out after {timeout_sec}s.",
                    duration_ms=round((time.perf_counter() - started) * 1000.0, 2),
                )

        duration_ms = round((time.perf_counter() - started) * 1000.0, 2)
        stdout = (proc.stdout or "").strip()
        stderr = (proc.stderr or "").strip()

        if proc.returncode != 0:
            return SandboxResult(
                success=False,
                backend=self.name,
                ast_verified=True,
                code=code,
                stdout=stdout,
                stderr=stderr or f"Exited with status {proc.returncode}",
                duration_ms=duration_ms,
            )

        parsed: dict[str, Any] = {}
        if stdout:
            try:
                maybe_json = json.loads(stdout.splitlines()[-1])
                if isinstance(maybe_json, dict):
                    parsed = maybe_json
            except json.JSONDecodeError:
                pass

        return SandboxResult(
            success=True,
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
