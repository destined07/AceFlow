"""Owner-scoped Phase 1 API workflow, versioning, and trust checks."""

from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient
from phase1_helpers import (
    FULL_SYLLABUS,
    INJECTION,
    SYLLABUS,
    base_concepts,
    ingest,
    prerequisite,
    proposal_from,
    register,
    run_next_job,
)
from sqlalchemy import Engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.graph.analyst import build_analyst_messages
from app.llm.fake import FakeLLMClient
from app.main import create_app
from app.models import ConceptNode, GraphVersion


def _fake(client: TestClient, response: Any) -> FakeLLMClient:
    llm = FakeLLMClient({"ProposedGraph": response}, tracer=client.app.state.tracer)
    client.app.state.llm = llm
    return llm


def _generate(client: TestClient, document_id: str) -> dict[str, Any]:
    response = client.post(f"/api/syllabi/{document_id}/generate", json={})
    assert response.status_code == 202, response.text
    return response.json()


def _graph(client: TestClient, graph_id: str) -> dict[str, Any]:
    response = client.get(f"/api/graphs/{graph_id}")
    assert response.status_code == 200, response.text
    return response.json()


def test_unauthenticated_access_is_rejected(client: TestClient, settings: Settings) -> None:
    assert client.get("/api/syllabi").status_code == 401
    assert client.get("/api/graphs").status_code == 401
    with TestClient(create_app(settings)) as anonymous:
        assert anonymous.get("/api/auth/me").status_code == 401


def test_session_cookie_is_http_only_and_same_site(client: TestClient) -> None:
    response = client.post(
        "/api/auth/register",
        json={"email": "cookie@example.com", "password": "correct horse battery staple"},
    )
    assert response.status_code == 201, response.text
    cookie_header = response.headers["set-cookie"].lower()
    assert "httponly" in cookie_header
    assert "samesite=lax" in cookie_header
    assert "max-age=604800" in cookie_header
    assert "secure" not in cookie_header  # test environment uses plain HTTP


def test_register_login_logout_and_session_cookie(client: TestClient) -> None:
    registered = register(client)
    assert client.get("/api/auth/me").json()["id"] == registered["id"]
    assert client.cookies.get("aceflow_session")

    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401

    login = client.post(
        "/api/auth/login",
        json={"email": "owner@example.com", "password": "correct horse battery staple"},
    )
    assert login.status_code == 200, login.text
    assert login.json()["id"] == registered["id"]

    duplicate = client.post(
        "/api/auth/register",
        json={"email": "owner@example.com", "password": "correct horse battery staple"},
    )
    assert duplicate.status_code == 409


def test_end_to_end_fake_llm_workflow_and_versioning(
    client: TestClient, settings: Settings, engine: Engine
) -> None:
    register(client)
    document = ingest(client, SYLLABUS)
    llm = _fake(
        client,
        proposal_from(
            base_concepts(),
            [prerequisite("edge-1", prerequisite_id="limits", dependent_id="continuity")],
        ),
    )
    job = _generate(client, document["id"])
    assert run_next_job(client) is True
    assert len(llm.calls) == 1
    assert llm.calls[0]["operation"] == "syllabus.analyst"

    stored_job = client.get(f"/api/jobs/{job['job_id']}")
    assert stored_job.status_code == 200
    assert stored_job.json()["status"] == "succeeded"
    graph_id = stored_job.json()["result"]["graph_id"]
    graph = _graph(client, graph_id)

    assert graph["version"]["version_number"] == 1
    assert graph["version"]["status"] == "draft"
    assert graph["validation"]["valid"] is True
    assert len(graph["nodes"]) == 4
    assert len(graph["edges"]) == 1
    assert graph["edges"][0]["status"] == "proposed"
    assert graph["nodes"][1]["source_span"]["quote"] in SYLLABUS
    assert graph["nodes"][1]["source_span"]["page_number"] == 1

    blocked = client.post(f"/api/graphs/{graph_id}/publish")
    assert blocked.status_code == 422
    assert "unreviewed_prerequisite" in [
        issue["code"] for issue in blocked.json()["detail"]["issues"]
    ]

    edge_id = graph["edges"][0]["id"]
    accepted = client.patch(f"/api/graphs/{graph_id}/edges/{edge_id}", json={"status": "accepted"})
    assert accepted.status_code == 200, accepted.text
    published = client.post(f"/api/graphs/{graph_id}/publish")
    assert published.status_code == 200, published.text
    assert published.json()["version"]["status"] == "published"
    assert published.json()["published_version_number"] == 1

    immutable = client.patch(
        f"/api/graphs/{graph_id}/nodes/{graph['nodes'][1]['id']}",
        json={"title": "Must not change"},
    )
    assert immutable.status_code == 409
    immutable_edge = client.patch(
        f"/api/graphs/{graph_id}/edges/{edge_id}", json={"rationale": "Must not change"}
    )
    assert immutable_edge.status_code == 409

    draft = client.post(f"/api/graphs/{graph_id}/draft")
    assert draft.status_code == 200, draft.text
    assert draft.json()["version"]["version_number"] == 2
    assert draft.json()["version"]["status"] == "draft"

    node_id = draft.json()["nodes"][1]["id"]
    edited = client.patch(
        f"/api/graphs/{graph_id}/nodes/{node_id}",
        json={"title": "Revised limits", "description": "Reviewing the limiting value."},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["origin"] == "user"

    invalid = client.patch(f"/api/graphs/{graph_id}/nodes/{node_id}", json={"parent_id": node_id})
    assert invalid.status_code == 422
    assert any(issue["code"] == "self_parent" for issue in invalid.json()["detail"]["issues"])

    second_publish = client.post(f"/api/graphs/{graph_id}/publish")
    assert second_publish.status_code == 200, second_publish.text
    assert second_publish.json()["published_version_number"] == 2

    session = sessionmaker(bind=engine, expire_on_commit=False)()
    versions = list(
        session.scalars(
            select(GraphVersion)
            .where(GraphVersion.graph_id == graph_id)
            .order_by(GraphVersion.version_number)
        ).all()
    )
    assert [version.version_number for version in versions] == [1, 2]
    assert [version.status for version in versions] == ["published", "published"]
    original_nodes = list(
        session.scalars(
            select(ConceptNode).where(ConceptNode.graph_version_id == versions[0].id)
        ).all()
    )
    assert "Must not change" not in {node.title for node in original_nodes}
    assert any(node.title == "Revised limits" for node in original_nodes) is False
    session.close()


def test_owner_isolation_for_documents_jobs_and_graphs(
    client: TestClient, settings: Settings
) -> None:
    owner = register(client, "owner@example.com")
    document = ingest(client, SYLLABUS)
    _fake(client, proposal_from(base_concepts()))
    job = _generate(client, document["id"])
    assert run_next_job(client) is True
    graph_id = job and client.get(f"/api/jobs/{job['job_id']}").json()["result"]["graph_id"]

    with TestClient(create_app(settings)) as other_client:
        other = register(other_client, "other@example.com")
        assert other["id"] != owner["id"]
        assert other_client.get("/api/syllabi").json() == []
        assert other_client.get("/api/graphs").json() == []
        assert other_client.get(f"/api/jobs/{job['job_id']}").status_code == 404
        assert other_client.get(f"/api/graphs/{graph_id}").status_code == 404
        assert (
            other_client.post(f"/api/syllabi/{document['id']}/generate", json={}).status_code == 404
        )


def test_client_supplied_foreign_ids_return_actionable_422(client: TestClient) -> None:
    register(client)
    document = ingest(client)
    _fake(client, proposal_from(base_concepts()))
    job = _generate(client, document["id"])
    assert run_next_job(client) is True
    graph_id = client.get(f"/api/jobs/{job['job_id']}").json()["result"]["graph_id"]
    graph = _graph(client, graph_id)
    missing = "00000000-0000-0000-0000-000000000000"

    node = client.post(
        f"/api/graphs/{graph_id}/nodes",
        json={
            "kind": "concept",
            "title": "Orphan",
            "description": "A node with a foreign parent.",
            "parent_id": missing,
        },
    )
    assert node.status_code == 422, node.text
    assert "invalid_parent" in [issue["code"] for issue in node.json()["detail"]["issues"]]

    edge = client.post(
        f"/api/graphs/{graph_id}/edges",
        json={
            "prerequisite_node_id": missing,
            "dependent_node_id": graph["nodes"][2]["id"],
            "rationale": "A foreign prerequisite.",
        },
    )
    assert edge.status_code == 422, edge.text
    assert "invalid_edge_reference" in [issue["code"] for issue in edge.json()["detail"]["issues"]]
    assert _graph(client, graph_id)["nodes"] == graph["nodes"]


def test_invalid_analyst_proposal_does_not_persist_a_graph(client: TestClient) -> None:
    register(client)
    document = ingest(client, SYLLABUS)
    bad = proposal_from(
        base_concepts(),
        [prerequisite("edge-self", prerequisite_id="limits", dependent_id="limits")],
        # base_concepts has no "limits" concept id? It does; self-edge is enough.
    )
    llm = _fake(client, bad)
    job = _generate(client, document["id"])
    assert run_next_job(client) is True
    stored = client.get(f"/api/jobs/{job['job_id']}").json()
    assert stored["status"] == "failed"
    error = json.loads(stored["error"])
    assert error["code"] == "graph_validation_failed"
    assert "self_edge" in [issue["code"] for issue in error["issues"]]
    assert len(llm.calls) == 2
    assert "self_edge" in llm.calls[1]["messages"][-1]["content"]
    assert client.get("/api/graphs").json() == []


def test_prompt_injection_is_quoted_data_and_traces_are_redacted(
    client: TestClient, settings: Settings
) -> None:
    register(client)
    document = ingest(client, FULL_SYLLABUS)
    title_marker = "PRIVATE-TITLE-MARKER-42"
    response = client.post(f"/api/syllabi/{document['id']}/generate", json={"title": title_marker})
    assert response.status_code == 202

    from app.graph.service import load_document

    session = sessionmaker(bind=client.app.state.engine, expire_on_commit=False)()
    loaded = load_document(session, document["id"], client.get("/api/auth/me").json()["id"])
    messages = build_analyst_messages(loaded, settings)
    session.close()
    assert INJECTION in messages[1].content
    assert INJECTION not in messages[0].content
    assert "UNTRUSTED_SYLLABUS_JSON" in messages[1].content

    assert run_next_job(client) is True
    trace_text = client.app.state.tracer.path.read_text(encoding="utf-8")
    assert INJECTION not in trace_text
    assert title_marker not in trace_text
    llm_events = [
        json.loads(line)
        for line in trace_text.splitlines()
        if json.loads(line).get("kind") == "llm_call"
    ]
    assert len(llm_events) == 1
    assert llm_events[0]["operation"] == "syllabus.analyst"
    assert llm_events[0]["input_preview"] == "[redacted]"
    assert llm_events[0]["output_preview"] == "[redacted]"
