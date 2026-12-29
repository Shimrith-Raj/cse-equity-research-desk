import pytest

from cse_desk.sandbox.ast_guard import SandboxSecurityError, validate_python_code


def test_allows_safe_quant_script() -> None:
    code = """
import json
import math
import statistics

vals = [1.0, 2.0, 3.0]
print(json.dumps({"mean": statistics.mean(vals), "sqrt": math.sqrt(4)}))
"""
    validate_python_code(code)


@pytest.mark.parametrize(
    "bad_code",
    [
        "import os\nos.system('echo hi')",
        "import subprocess\nsubprocess.run(['dir'])",
        "from socket import socket",
        "import sys\nprint(sys.version)",
        "open('secret.txt', 'r')",
        "eval('1+1')",
        "exec('x=1')",
        "__import__('os')",
        "getattr({}, '__class__')",
        "x = ().__class__.__bases__",
    ],
)
def test_blocks_unsafe_code(bad_code: str) -> None:
    with pytest.raises(SandboxSecurityError):
        validate_python_code(bad_code)
