from cse_desk.sandbox.local_subprocess import LocalSubprocessSandbox


async def test_sandbox_executes_and_returns_json() -> None:
    sb = LocalSubprocessSandbox()
    code = """
import json
rev = INPUT_DATA["rev"]
ni = INPUT_DATA["ni"]
print(json.dumps({"margin": round((ni / rev) * 100.0, 2)}))
"""
    res = await sb.execute(code, {"rev": 100.0, "ni": 12.5}, timeout_sec=5)
    assert res.success is True
    assert res.ast_verified is True
    assert res.data == {"margin": 12.5}


async def test_sandbox_blocks_forbidden_import() -> None:
    sb = LocalSubprocessSandbox()
    res = await sb.execute("import os\nprint(os.getcwd())", {}, timeout_sec=5)
    assert res.success is False
    assert res.ast_verified is False
    assert "blocked" in res.stderr.lower()


async def test_sandbox_enforces_timeout() -> None:
    sb = LocalSubprocessSandbox()
    res = await sb.execute("while True:\n    pass", {}, timeout_sec=1)
    assert res.success is False
    assert "timed out" in res.stderr.lower()
