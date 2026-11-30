"""Guided demo isolation, lifecycle, and workspace tests."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from phase1_helpers import ingest, register, run_next_job

from app.config import Settings
from app.demo import DEMO_USER_ID
from app.main import create_app


@pytest.fixture
def second_client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as client:
        yield client


def _demo_graph_id(client: TestClient) -> str:
    graphs = client.get("/api/graphs").json()
    assert len(graphs) == 1
    assert graphs[0]["status"] == "published"
    assert graphs[0]["node_count"] >= 6
    return graphs[0]["id"]


def test_demo_mode_can_be_disabled(settings: Settings) -> None:
    disabled = settings.model_copy(update={"demo_mode": False})
    with TestClient(create_app(disabled)) as client:
        assert client.post("/api/demo/start").status_code == 404


def test_demo_start_creates_isolated_published_workspace(
    settings: Settings, client: TestClient, second_client: TestClient
) -> None:
    real_user = register(client, "real@example.com")
    real_document = ingest(client)
    generated = client.post(f"/api/syllabi/{real_document['id']}/generate", json={})
    assert generated.status_code == 202
    assert run_next_job(client)
    real_graphs = client.get("/api/graphs").json()
    assert real_graphs

    start = second_client.post("/api/demo/start")
    assert start.status_code == 200, start.text
    assert "httponly" in start.headers["set-cookie"].lower()
    assert "samesite=lax" in start.headers["set-cookie"].lower()

    me = second_client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["id"] == DEMO_USER_ID
    assert me.json()["email"] == settings.demo_email
    assert me.json()["is_demo"] is True
    assert client.get("/api/auth/me").json()["is_demo"] is False

    demo_graph_id = _demo_graph_id(second_client)
    assert second_client.get(f"/api/graphs/{demo_graph_id}/published").status_code == 200
    concepts = second_client.get(f"/api/graphs/{demo_graph_id}/concepts").json()
    assert any(concept["title"] == "Breadth-first search" for concept in concepts)

    assert client.get(f"/api/graphs/{demo_graph_id}").status_code == 404
    assert second_client.get(f"/api/graphs/{real_graphs[0]['id']}").status_code == 404
    assert second_client.get(f"/api/jobs/{generated.json()['job_id']}").status_code == 404
    assert real_user["email"] == "real@example.com"


def test_demo_reset_revokes_sessions_and_preserves_real_users(
    settings: Settings, client: TestClient, second_client: TestClient
) -> None:
    register(client, "real@example.com")
    real_graphs_before = client.get("/api/graphs").json()

    start = second_client.post("/api/demo/start")
    assert start.status_code == 200
    old_token = second_client.cookies.get(settings.session_cookie_name)
    assert old_token
    old_graph_id = _demo_graph_id(second_client)

    reset = second_client.post("/api/demo/reset")
    assert reset.status_code == 200, reset.text
    assert second_client.get("/api/auth/me").json()["id"] == DEMO_USER_ID
    new_graph_id = _demo_graph_id(second_client)
    assert new_graph_id != old_graph_id

    stale = TestClient(create_app(settings))
    stale.cookies.set(settings.session_cookie_name, old_token)
    assert stale.get("/api/auth/me").status_code == 401

    assert client.get("/api/auth/me").status_code == 200
    assert client.get("/api/graphs").json() == real_graphs_before
    stale.close()


def test_demo_account_cannot_be_registered_or_logged_into(
    settings: Settings, client: TestClient
) -> None:
    reserved = client.post(
        "/api/auth/register",
        json={"email": settings.demo_email, "password": "correct horse battery staple"},
    )
    assert reserved.status_code == 409

    assert client.post("/api/demo/start").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    login = client.post(
        "/api/auth/login",
        json={"email": settings.demo_email, "password": "correct horse battery staple"},
    )
    assert login.status_code == 401
    assert client.get("/api/auth/me").status_code == 401
