"""Strict AST allowlist validator for sandboxed quantitative Python scripts."""

from __future__ import annotations

import ast

ALLOWED_IMPORTS: frozenset[str] = frozenset(
    {"math", "statistics", "decimal", "json", "datetime", "random"}
)

BLOCKED_NAMES: frozenset[str] = frozenset(
    {
        "eval",
        "exec",
        "compile",
        "__import__",
        "open",
        "input",
        "globals",
        "locals",
        "vars",
        "getattr",
        "setattr",
        "delattr",
        "breakpoint",
        "exit",
        "quit",
        "memoryview",
        "object",
        "type",
    }
)


class SandboxSecurityError(ValueError):
    """Raised when generated Python code violates the AST sandbox policy."""


def validate_python_code(code: str) -> None:
    """Validate that `code` only uses safe pure-Python math/stats operations."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise SandboxSecurityError(f"Syntax error in sandbox script: {exc}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_IMPORTS:
                    raise SandboxSecurityError(
                        f"Line {node.lineno}: import '{alias.name}' is blocked. "
                        f"Allowed: {sorted(ALLOWED_IMPORTS)}"
                    )

        elif isinstance(node, ast.ImportFrom):
            module = (node.module or "").split(".")[0]
            if module not in ALLOWED_IMPORTS:
                raise SandboxSecurityError(
                    f"Line {node.lineno}: 'from {node.module} import ...' is blocked. "
                    f"Allowed: {sorted(ALLOWED_IMPORTS)}"
                )

        elif isinstance(node, ast.Name):
            if node.id in BLOCKED_NAMES:
                raise SandboxSecurityError(
                    f"Line {node.lineno}: identifier '{node.id}' is blocked in sandbox."
                )

        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise SandboxSecurityError(
                    f"Line {node.lineno}: dunder attribute '{node.attr}' is blocked in sandbox."
                )
