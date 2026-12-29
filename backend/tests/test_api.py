from fastapi.testclient import TestClient

from cse_desk.api.app import app


def test_health_companies_and_macro() -> None:
    with TestClient(app) as client:
        h = client.get("/api/health")
        assert h.status_code == 200
        assert h.json()["agent_count"] == 10

        c = client.get("/api/companies")
        assert c.status_code == 200
        tickers = [x["ticker"] for x in c.json()]
        assert "JKH.N0000" in tickers
        assert "SAMP.N0000" in tickers

        m = client.get("/api/macro?data_mode=fixture")
        assert m.status_code == 200
        assert m.json()["cbsl_opr_pct"] > 0


def test_auth_status_and_routing() -> None:
    with TestClient(app) as client:
        st = client.get("/api/auth/status")
        assert st.status_code == 200
        providers = {p["provider"]: p for p in st.json()["providers"]}
        assert {"claude", "antigravity", "openai", "demo"}.issubset(providers)

        # Ensure CLI session fields are present
        assert "available_cli_binaries" in providers["claude"]
        assert "available_cli_binaries" in providers["antigravity"]

        # Switch back cleanly to demo mode after any CLI session test
        if providers["claude"]["available_cli_binaries"]:
            conn = client.post(
                "/api/auth/connect",
                json={"provider": "claude", "auth_method": "cli_session", "cli_binary": "claude"},
            )
            assert conn.status_code == 200
            assert conn.json()["llm_mode"] == "live"
            assert conn.json()["hub_model"] == "claude-cli/sonnet"
            disc = client.post("/api/auth/disconnect", json={"provider": "claude"})
            assert disc.status_code == 200

        if providers["antigravity"]["available_cli_binaries"]:
            bin_name = providers["antigravity"]["available_cli_binaries"][0]
            conn2 = client.post(
                "/api/auth/connect",
                json={"provider": "antigravity", "auth_method": "cli_session", "cli_binary": bin_name},
            )
            assert conn2.status_code == 200
            assert conn2.json()["llm_mode"] == "live"
            disc2 = client.post("/api/auth/disconnect", json={"provider": "antigravity"})
            assert disc2.status_code == 200

        reset = client.post("/api/auth/routing", json={"llm_mode": "demo"})
        assert reset.status_code == 200
        assert reset.json()["llm_mode"] == "demo"


def test_run_stream_and_markdown_export() -> None:
    with TestClient(app) as client:
        start = client.post(
            "/api/runs",
            json={"ticker": "JKH.N0000", "data_mode": "fixture", "inject_error_demo": False, "force_refresh": True},
        )
        assert start.status_code == 200
        run_id = start.json()["run_id"]

        with client.stream("GET", f"/api/runs/{run_id}/stream") as resp:
            assert resp.status_code == 200
            body = "".join(resp.iter_text())
        assert "run_completed" in body

        run = client.get(f"/api/runs/{run_id}")
        assert run.status_code == 200
        assert run.json()["verification_report"]["passed"] is True

        md = client.get(f"/api/runs/{run_id}/export/markdown")
        assert md.status_code == 200
        assert "John Keells Holdings PLC" in md.text
        assert "METRIC_ROE" in md.text
