"""Cross-platform launcher for official subscription CLIs (claude, agy, gemini)."""

from __future__ import annotations

import asyncio
import os
import shutil
import subprocess


def resolve_cli_executable(binary: str) -> str | None:
    """Resolve CLI binary path, preferring .cmd/.exe over .ps1 on Windows."""
    if os.name == "nt":
        for candidate in (f"{binary}.cmd", f"{binary}.exe", binary):
            found = shutil.which(candidate)
            if found:
                return found
        return None
    return shutil.which(binary)


def build_cli_command(binary: str, args: list[str]) -> list[str] | None:
    path = resolve_cli_executable(binary)
    if not path:
        return None
    lower = path.lower()
    if lower.endswith(".ps1"):
        return [
            "powershell",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            path,
            *args,
        ]
    return [path, *args]


def _run_subprocess_sync(cmd: list[str], timeout_sec: int) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            text=True,
            capture_output=True,
            timeout=timeout_sec,
            check=False,
        )
        return proc.returncode, (proc.stdout or "").strip(), (proc.stderr or "").strip()
    except subprocess.TimeoutExpired:
        return -1, "", f"CLI timed out after {timeout_sec}s."
    except Exception as exc:
        return -2, "", str(exc)


async def run_cli_prompt(
    binary: str,
    prompt: str,
    model_hint: str | None = None,
    timeout_sec: int = 45,
) -> tuple[bool, str, str]:
    """Execute a documented non-interactive print-mode prompt via official CLI."""
    if binary == "claude":
        args = ["-p", prompt, "--output-format", "text"]
        if model_hint in ("sonnet", "haiku", "opus"):
            args.extend(["--model", model_hint])
    elif binary == "agy":
        args = ["-p", prompt, "--output-format", "text", "--disable-slash-commands"]
    elif binary == "gemini":
        args = ["-p", prompt]
    else:
        return False, "", f"Unsupported CLI binary '{binary}'."

    cmd = build_cli_command(binary, args)
    if not cmd:
        return False, "", f"CLI '{binary}' not found on PATH."

    code, stdout, stderr = await asyncio.to_thread(_run_subprocess_sync, cmd, timeout_sec)
    if code == 0 and stdout:
        return True, stdout, stderr
    detail = stderr or stdout or f"Exited with status {code}"
    return False, stdout, detail
