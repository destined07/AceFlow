"""Phase 2 published-graph reading, concept navigation, and owner isolation."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient
from phase1_helpers import ingest, prerequisite, proposal_from, register, run_next_job
from sqlalchemy import Engine, select
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.llm.fake import FakeLLMClient
from app.main import create_app
from app.models import ConceptNode, GraphVersion

MULTI_MODULE_TEXT = (
    "Unit Algebra. Linear equations use inverse operations. "
    "Quadratic equations use factoring. "
    "Unit Geometry. Triangles have angle sums. "
    "Circles have radius and circumference."
)


def _concept(
    identifier: str,
    *,
    kind: str,
    parent_id: str | None,
    quote: str,
    title: str,
    order_index: int,
) -> dict[str, Any]:
    return {
        "id": identifier,
        "kind": kind,
        "title": title,
        "description": f"{title} appears in the syllabus structure.",
        "parent_id": parent_id,
        "source_page": 1,
        "source_quote": quote,
        "confidence": 0.9,
    }


def _proposal() -> tuple[dict[str, Any], str]:
    concepts = [
        _concept(
            "unit-algebra",
            kind="unit",
            parent_id=None,
            quote="Unit Algebra.",
            title="Algebra",
            order_index=0,
        ),
        _concept(
            "topic-equations",
            kind="topic",
            parent_id="unit-algebra",
            quote="Linear equations use inverse operations.",
            title="Equations",
            order_index=0,
        ),
        _concept(
            "linear-equations",
            kind="concept",
            parent_id="topic-equations",
            quote="Linear equations use inverse operations.",
            title="Linear equations",
            order_index=0,
        ),
        _concept(
            "quadratic-equations",
            kind="concept",
            parent_id="topic-equations",
            quote="Quadratic equations use factoring.",
            title="Quadratic equations",
            order_index=1,
        ),
        _concept(
            "unit-geometry",
            kind="unit",
            parent_id=None,
            quote="Unit Geometry.",
            title="Geometry",
            order_index=1,
        ),
        _concept(
            "topic-shapes",
            kind="topic",
            parent_id="unit-geometry",
            quote="Triangles have angle sums.",
            title="Shapes",
            order_index=0,
        ),
        _concept(
            "triangles",
            kind="concept",
            parent_id="topic-shapes",
            quote="Triangles have angle sums.",
            title="Triangles",
            order_index=0,
        ),
        _concept(
            "circles",
            kind="concept",
            parent_id="topic-shapes",
            quote="Circles have radius and circumference.",
            title="Circles",
            order_index=1,
        ),
    ]
    edges = [
        prerequisite(
            "linear-before-quadratic",
            prerequisite_id="linear-equations",
            dependent_id="quadratic-equations",
            rationale="Factoring builds on solving linear equations.",
            quote="Quadratic equations use factoring.",
        ),
        prerequisite(
            "triangles-before-circles",
            prerequisite_id="triangles",
            dependent_id="circles",
            rationale="Circle angles extend triangle angle reasoning.",
            quote="Circles have radius and circumference.",
        ),
    ]
    return proposal_from(concepts, edges), "linear-equations"


def _publish(client: TestClient, text: str = MULTI_MODULE_TEXT) -> tuple[str, dict[str, Any]]:
    document = ingest(client, text, title="Phase 2 syllabus")
    proposal, _ = _proposal()
    llm = FakeLLMClient({"ProposedGraph": proposal}, tracer=client.app.state.tracer)
    client.app.state.llm = llm
    response = client.post(
        f"/api/syllabi/{document['id']}/generate", json={"title": "Phase 2 graph"}
    )
    assert response.status_code == 202, response.text
    assert run_next_job(client, llm=llm) is True
    graph_id = client.get(f"/api/jobs/{response.json()['job_id']}").json()["result"]["graph_id"]
    draft = client.get(f"/api/graphs/{graph_id}").json()
    for edge in draft["edges"]:
        accepted = client.patch(
            f"/api/graphs/{graph_id}/edges/{edge['id']}", json={"status": "accepted"}
        )
        assert accepted.status_code == 200, accepted.text
    published = client.post(f"/api/graphs/{graph_id}/publish")
    assert published.status_code == 200, published.text
    return graph_id, published.json()


def _find_node(nodes: list[dict[str, Any]], title: str) -> dict[str, Any]:
    return next(node for node in nodes if node["title"] == title)


def test_published_graph_and_multi_module_concept_context(client: TestClient) -> None:
    register(client)
    graph_id, _published = _publish(client)

    response = client.get(f"/api/graphs/{graph_id}/published")
    assert response.status_code == 200, response.text
    published_graph = response.json()
    assert published_graph["version"]["status"] == "published"
    assert published_graph["version"]["version_number"] == 1
    assert published_graph["validation"]["valid"] is True
    assert len(published_graph["nodes"]) == 8
    assert published_graph["document"]["filename"] == "pasted-syllabus.txt"

    linear = _find_node(published_graph["nodes"], "Linear equations")
    detail = client.get(f"/api/graphs/{graph_id}/concepts/{linear['id']}")
    assert detail.status_code == 200, detail.text
    body = detail.json()

    assert body["graph_id"] == graph_id
    assert body["graph_title"] == "Phase 2 graph"
    assert body["concept"]["title"] == "Linear equations"
    assert body["module"]["title"] == "Algebra"
    assert body["module_position"] == 3
    assert body["module_size"] == 4
    assert body["graph_node_count"] == 8
    assert [item["title"] for item in body["module_concepts"]] == [
        "Algebra",
        "Equations",
        "Linear equations",
        "Quadratic equations",
    ]
    assert [item["concept"]["title"] for item in body["prerequisites"]] == []
    assert [item["concept"]["title"] for item in body["dependents"]] == ["Quadratic equations"]
    assert body["dependents"][0]["rationale"].startswith("Factoring builds")
    assert body["next"]["title"] == "Quadratic equations"
    assert body["previous"] is None
    assert body["concept"]["source_span"]["quote"] in MULTI_MODULE_TEXT


def test_prerequisites_dependents_and_search_with_module_filter(client: TestClient) -> None:
    register(client)
    graph_id, _ = _publish(client)
    graph = client.get(f"/api/graphs/{graph_id}/published").json()
    quadratic = _find_node(graph["nodes"], "Quadratic equations")
    algebra = _find_node(graph["nodes"], "Algebra")
    geometry = _find_node(graph["nodes"], "Geometry")

    detail = client.get(f"/api/graphs/{graph_id}/concepts/{quadratic['id']}")
    assert detail.status_code == 200, detail.text
    body = detail.json()
    assert [item["concept"]["title"] for item in body["prerequisites"]] == ["Linear equations"]
    assert body["previous"]["title"] == "Linear equations"
    assert body["next"] is None
    assert body["module"]["title"] == "Algebra"

    all_results = client.get(f"/api/graphs/{graph_id}/concepts")
    assert all_results.status_code == 200, all_results.text
    assert len(all_results.json()) == 8
    assert {item["module_id"] for item in all_results.json()} == {algebra["id"], geometry["id"]}

    searched = client.get(f"/api/graphs/{graph_id}/concepts", params={"query": "QUADRATIC"})
    assert [item["title"] for item in searched.json()] == ["Quadratic equations"]

    module_results = client.get(
        f"/api/graphs/{graph_id}/concepts", params={"module_id": geometry["id"]}
    )
    assert {item["title"] for item in module_results.json()} == {
        "Geometry",
        "Shapes",
        "Triangles",
        "Circles",
    }

    bounded = client.get(
        f"/api/graphs/{graph_id}/concepts", params={"module_id": geometry["id"], "limit": 2}
    )
    assert len(bounded.json()) == 2

    invalid_limit = client.get(f"/api/graphs/{graph_id}/concepts", params={"limit": 500})
    assert invalid_limit.status_code == 422


def test_navigation_reads_published_version_after_a_new_draft(client: TestClient) -> None:
    register(client)
    graph_id, _ = _publish(client)
    graph = client.get(f"/api/graphs/{graph_id}/published").json()
    linear = _find_node(graph["nodes"], "Linear equations")

    draft = client.post(f"/api/graphs/{graph_id}/draft")
    assert draft.status_code == 200, draft.text
    draft_linear = _find_node(draft.json()["nodes"], "Linear equations")
    edited = client.patch(
        f"/api/graphs/{graph_id}/nodes/{draft_linear['id']}",
        json={"title": "Revised but unpublished"},
    )
    assert edited.status_code == 200, edited.text

    published_again = client.get(f"/api/graphs/{graph_id}/published").json()
    assert published_again["version"]["version_number"] == 1
    assert "Revised but unpublished" not in {node["title"] for node in published_again["nodes"]}

    detail = client.get(f"/api/graphs/{graph_id}/concepts/{linear['id']}")
    assert detail.status_code == 200, detail.text
    assert detail.json()["concept"]["title"] == "Linear equations"

    searched = client.get(
        f"/api/graphs/{graph_id}/concepts", params={"query": "Revised but unpublished"}
    )
    assert searched.json() == []


def test_missing_unpublished_and_foreign_resources_return_404(
    client: TestClient, settings: Settings
) -> None:
    owner = register(client)
    document = ingest(client, MULTI_MODULE_TEXT)
    draft_job = client.post(f"/api/syllabi/{document['id']}/generate", json={})
    assert draft_job.status_code == 202
    assert run_next_job(client) is True
    draft_graph_id = (
        draft_job.json()
        and client.get(f"/api/jobs/{draft_job.json()['job_id']}").json()["result"]["graph_id"]
    )

    assert client.get(f"/api/graphs/{draft_graph_id}/published").status_code == 404
    assert client.get(f"/api/graphs/{draft_graph_id}/concepts").status_code == 404

    graph_id, _ = _publish(client)
    assert client.get(f"/api/graphs/{graph_id}/concepts/not-a-uuid").status_code == 404
    assert (
        client.get(
            f"/api/graphs/{graph_id}/concepts/00000000-0000-0000-0000-000000000000"
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/graphs/{graph_id}/concepts", params={"module_id": "not-a-module"}
        ).status_code
        == 404
    )
    non_module = _find_node(
        client.get(f"/api/graphs/{graph_id}/published").json()["nodes"], "Equations"
    )
    assert (
        client.get(
            f"/api/graphs/{graph_id}/concepts", params={"module_id": non_module["id"]}
        ).status_code
        == 404
    )

    with TestClient(create_app(settings)) as other_client:
        other = register(other_client, "phase2-other@example.com")
        assert other["id"] != owner["id"]
        assert other_client.get(f"/api/graphs/{graph_id}/published").status_code == 404
        assert other_client.get(f"/api/graphs/{graph_id}/concepts").status_code == 404
        assert (
            other_client.get(
                f"/api/graphs/{graph_id}/concepts/{_published_concept_id(client, graph_id)}"
            ).status_code
            == 404
        )


def _published_concept_id(client: TestClient, graph_id: str) -> str:
    graph = client.get(f"/api/graphs/{graph_id}/published").json()
    return graph["nodes"][0]["id"]


def test_large_published_graph_search_is_bounded(engine: Engine, client: TestClient) -> None:
    register(client)
    lines = ["Unit Large. A broad unit with many testable concepts."]
    concepts: list[dict[str, Any]] = [
        _concept(
            "unit-large",
            kind="unit",
            parent_id=None,
            quote="Unit Large.",
            title="Large unit",
            order_index=0,
        )
    ]
    for topic_index in range(3):
        topic_id = f"topic-{topic_index}"
        quote = f"Topic {topic_index} groups related ideas."
        lines.append(quote)
        concepts.append(
            _concept(
                topic_id,
                kind="topic",
                parent_id="unit-large",
                quote=quote,
                title=f"Topic {topic_index}",
                order_index=topic_index,
            )
        )
        for concept_index in range(20):
            number = topic_index * 20 + concept_index
            identifier = f"concept-{number:02d}"
            quote = f"Concept {number:02d} statement is covered here."
            lines.append(quote)
            concepts.append(
                _concept(
                    identifier,
                    kind="concept",
                    parent_id=topic_id,
                    quote=quote,
                    title=f"Concept {number:02d}",
                    order_index=concept_index,
                )
            )

    proposal = proposal_from(concepts)
    llm = FakeLLMClient({"ProposedGraph": proposal}, tracer=client.app.state.tracer)
    client.app.state.llm = llm
    document = ingest(client, " ".join(lines), title="Large syllabus")
    queued = client.post(f"/api/syllabi/{document['id']}/generate", json={})
    assert queued.status_code == 202, queued.text
    assert run_next_job(client, llm=llm) is True
    graph_id = client.get(f"/api/jobs/{queued.json()['job_id']}").json()["result"]["graph_id"]
    assert client.post(f"/api/graphs/{graph_id}/publish").status_code == 200

    published = client.get(f"/api/graphs/{graph_id}/published").json()
    assert len(published["nodes"]) == 64

    found = client.get(
        f"/api/graphs/{graph_id}/concepts", params={"query": "concept 42", "limit": 10}
    )
    assert found.status_code == 200, found.text
    assert [item["title"] for item in found.json()] == ["Concept 42"]

    module = _find_node(published["nodes"], "Large unit")
    bounded = client.get(f"/api/graphs/{graph_id}/concepts", params={"module_id": module["id"]})
    assert len(bounded.json()) == 64

    detail = client.get(
        f"/api/graphs/{graph_id}/concepts/{_find_node(published['nodes'], 'Concept 42')['id']}"
    )
    assert detail.status_code == 200, detail.text
    assert detail.json()["module_size"] == 64
    assert detail.json()["graph_node_count"] == 64

    session = sessionmaker(bind=engine, expire_on_commit=False)()
    versions = list(session.scalars(select(GraphVersion).where(GraphVersion.graph_id == graph_id)))
    assert len(versions) == 1
    stored_nodes = list(
        session.scalars(select(ConceptNode).where(ConceptNode.graph_version_id == versions[0].id))
    )
    assert len(stored_nodes) == 64
    session.close()
