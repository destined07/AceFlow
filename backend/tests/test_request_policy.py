"""Request policy checks for public deployment."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _settings(tmp_path: Path) -> Settings:
    return Settings(
        environment="test",
        database_url=f"sqlite:///{tmp_path / 'policy.db'}",
        auto_create_tables=True,
        llm_provider="fake",
    )


def test_mutating_request_rejects_unknown_origin(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "wrong-password"},
            headers={"Origin": "https://evil.example"},
        )
        assert response.status_code == 403
        assert response.json()["detail"] == "Origin not allowed"


def test_mutating_request_allows_configured_origin(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        response = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "wrong-password"},
            headers={"Origin": "http://localhost:3000"},
        )
        assert response.status_code == 401


def test_login_endpoint_is_rate_limited(tmp_path: Path) -> None:
    with TestClient(create_app(_settings(tmp_path))) as client:
        payload = {"email": "nobody@example.com", "password": "wrong-password"}
        statuses = [client.post("/api/auth/login", json=payload).status_code for _ in range(30)]
        assert statuses == [401] * 30
        limited = client.post("/api/auth/login", json=payload)
        assert limited.status_code == 429
        assert limited.headers["retry-after"] == "60"
