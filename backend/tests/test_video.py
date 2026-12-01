"""Video planning, rendering isolation, job lifecycle, and playback coverage."""

from __future__ import annotations

import shlex
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from phase1_helpers import (
    base_concepts,
    ingest,
    prerequisite,
    proposal_from,
    register,
    run_next_job,
)
from pydantic import ValidationError

from app.config import Settings
from app.llm.fake import FakeLLMClient
from app.main import create_app
from app.models import Job, VideoClip, VideoProject
from app.video.demo import build_fake_video_plan
from app.video.planner import (
    VideoConceptContext,
    VideoPlan,
    build_video_plan_messages,
    generate_video_plan,
)
from app.video.render import (
    RenderError,
    ServiceRenderer,
    StubRenderer,
    SubprocessRenderer,
    _clean_env,
)
from app.video.source import SourceValidationError, validate_manim_source

VALID_SOURCE = """from manim import *

class AceFlowScene(Scene):
    def construct(self):
        dot = Dot(color=BLUE)
        circle = Circle(color=GREEN)
        self.play(FadeIn(dot))
        self.play(Transform(dot, circle))
        self.wait(0.2)
"""

FIXTURE = Path(__file__).resolve().parents[1] / "app" / "video" / "sample.mp4"
VIDEO_TEXT = (
    "Unit 1: Limits and continuity. Limits describe the value approached by a function. "
    "Continuity requires the limit to equal the function value. "
    "Unit 2: Derivatives. A derivative measures an instantaneous rate of change."
)


def _publish_video_graph(client: TestClient) -> tuple[str, FakeLLMClient, dict[str, str]]:
    owner = register(client, "video-owner@example.com")
    document = ingest(client, VIDEO_TEXT, title="Video syllabus")
    proposal = proposal_from(
        base_concepts(),
        [prerequisite("limits-before-continuity")],
    )
    llm = FakeLLMClient(
        {"ProposedGraph": proposal, "VideoPlan": build_fake_video_plan},
        tracer=client.app.state.tracer,
    )
    client.app.state.llm = llm
    queued = client.post(f"/api/syllabi/{document['id']}/generate", json={"title": "Video map"})
    assert queued.status_code == 202, queued.text
    assert run_next_job(client, llm=llm) is True
    graph_id = client.get(f"/api/jobs/{queued.json()['job_id']}").json()["result"]["graph_id"]

    draft = client.get(f"/api/graphs/{graph_id}").json()
    for edge in draft["edges"]:
        accepted = client.patch(
            f"/api/graphs/{graph_id}/edges/{edge['id']}", json={"status": "accepted"}
        )
        assert accepted.status_code == 200, accepted.text
    published = client.post(f"/api/graphs/{graph_id}/publish")
    assert published.status_code == 200, published.text
    return graph_id, llm, owner


def _concept(client: TestClient, graph_id: str, title: str = "Limits") -> dict[str, str]:
    graph = client.get(f"/api/graphs/{graph_id}/published").json()
    node = next(item for item in graph["nodes"] if item["title"] == title)
    return {"id": node["id"], "title": node["title"]}


def _drain(client: TestClient, *, llm: FakeLLMClient, renderer=None) -> None:
    for _ in range(20):
        if not run_next_job(client, llm=llm, renderer=renderer):
            return
    raise AssertionError("job queue did not drain")


class SecondRenderFails:
    def __init__(self) -> None:
        self.calls = 0

    async def render(self, source: str, *, timeout_seconds: float, quality: str) -> bytes:
        self.calls += 1
        if self.calls == 2:
            raise RenderError("synthetic render failure")
        return FIXTURE.read_bytes()


class AlwaysRenders:
    async def render(self, source: str, *, timeout_seconds: float, quality: str) -> bytes:
        return FIXTURE.read_bytes()


def test_video_plan_schema_requires_coherent_unique_clips() -> None:
    payload = {
        "title": "Limits",
        "summary": "A short walkthrough.",
        "clips": [
            {
                "title": "Intuition",
                "objective": "See what a limit means.",
                "narration": "A limit describes a value being approached.",
                "visual_plan": "Animate a dot approaching a target.",
                "duration_seconds": 10,
                "manim_source": VALID_SOURCE,
            }
        ],
    }
    assert VideoPlan.model_validate(payload).clips[0].title == "Intuition"

    duplicate = {**payload, "clips": [payload["clips"][0], payload["clips"][0]]}
    with pytest.raises(ValidationError, match="clip titles must be unique"):
        VideoPlan.model_validate(duplicate)

    too_long = {
        **payload,
        "clips": [
            {**payload["clips"][0], "title": f"Clip {index}", "duration_seconds": 60}
            for index in range(4)
        ],
    }
    with pytest.raises(ValidationError, match="180 seconds"):
        VideoPlan.model_validate(too_long)

    with pytest.raises(ValidationError):
        VideoPlan.model_validate({**payload, "unexpected": True})


async def test_fake_director_plan_is_grounded_and_validates() -> None:
    context = VideoConceptContext(
        graph_title="Calculus",
        version_number=1,
        concept_id="limits",
        title="Limits",
        kind="concept",
        description="A limit describes the value a function approaches.",
        source_quote="Limits describe the value approached by a function.",
        dependents=["Continuity"],
    )
    llm = FakeLLMClient({"VideoPlan": build_fake_video_plan})
    plan = await generate_video_plan(llm, context, Settings(environment="test"))
    assert plan.title == "Limits"
    assert len(plan.clips) == 2
    assert all(clip.manim_source.startswith("from manim import *") for clip in plan.clips)
    assert all(validate_manim_source(clip.manim_source) == [] for clip in plan.clips)
    assert "Continuity" in plan.clips[1].narration
    messages = build_video_plan_messages(context)
    assert "UNTRUSTED_CONCEPT_JSON" in messages[1].content
    assert "A limit describes" in messages[1].content


@pytest.mark.parametrize(
    ("source", "needle"),
    [
        ("import os\nfrom manim import *\n", "import is not allowed"),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        open('/etc/passwd')\n",
            "not allowed",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        exec('print(1)')\n",
            "not allowed",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        self.play(Create(Circle()))\n"
            "        value = __import__('os')\n",
            "not allowed",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        self.play(Create(MathTex('x')))\n",
            "not allowed",
        ),
        (
            "from manim import *\nimport numpy as np\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        np.load('/etc/passwd')\n",
            "not allowed",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        self.play(Create(ImageMobject('/tmp/a.png')))\n",
            "not allowed",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        with open('/tmp/a', 'w') as handle:\n"
            "            handle.write('x')\n",
            "With is not allowed",
        ),
        ("from manim import *\nx = 1\n", "only imports and the scene class"),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n    pass\n",
            "construct",
        ),
        (
            "from manim import *\nclass Other(Scene):\n"
            "    def construct(self):\n        self.play(Create(Circle()))\n",
            "AceFlowScene",
        ),
        (
            "from manim import *\nclass AceFlowScene(Scene):\n"
            "    def construct(self):\n        self.play(Create(Circle()))\n"
            "    def helper(self):\n        pass\n",
            "only contain a construct method",
        ),
    ],
)
def test_source_validator_rejects_unsafe_or_malformed_scenes(source: str, needle: str) -> None:
    issues = validate_manim_source(source)
    assert issues, source
    assert any(needle in issue for issue in issues), issues


def test_source_validator_accepts_ordinary_manim() -> None:
    assert validate_manim_source(VALID_SOURCE) == []


async def test_subprocess_renderer_runs_in_disposable_directory(tmp_path: Path) -> None:
    fixture = shlex.quote(str(FIXTURE))
    script = tmp_path / "fake-manim"
    script.write_text(
        "#!/bin/sh\n"
        'media=""\n'
        "while [ $# -gt 0 ]; do\n"
        '  if [ "$1" = "--media_dir" ]; then media="$2"; shift 2; else shift; fi\n'
        "done\n"
        'mkdir -p "$media"\n'
        f'cp {fixture} "$media/clip.mp4"\n'
    )
    script.chmod(0o755)
    settings = Settings(
        environment="test",
        video_manim_command=str(script),
        video_media_dir=tmp_path / "media",
        video_render_timeout_seconds=10,
    )
    data = await SubprocessRenderer(settings).render(
        VALID_SOURCE, timeout_seconds=10, quality="low"
    )
    assert data == FIXTURE.read_bytes()
    assert not list(tmp_path.glob("aceflow-render-*"))


async def test_subprocess_renderer_reports_failure_and_timeout(tmp_path: Path) -> None:
    failing = tmp_path / "failing-manim"
    failing.write_text("#!/bin/sh\necho boom >&2\nexit 3\n")
    failing.chmod(0o755)
    settings = Settings(
        environment="test",
        video_manim_command=str(failing),
        video_media_dir=tmp_path / "media",
        video_render_timeout_seconds=10,
    )
    with pytest.raises(RenderError, match="exited with code 3"):
        await SubprocessRenderer(settings).render(VALID_SOURCE, timeout_seconds=10, quality="low")

    slow = tmp_path / "slow-manim"
    slow.write_text("#!/bin/sh\nsleep 5\n")
    slow.chmod(0o755)
    slow_settings = Settings(
        environment="test",
        video_manim_command=str(slow),
        video_media_dir=tmp_path / "media",
        video_render_timeout_seconds=10,
    )
    with pytest.raises(RenderError, match="exceeded"):
        await SubprocessRenderer(slow_settings).render(
            VALID_SOURCE, timeout_seconds=0.2, quality="low"
        )


async def test_unsafe_source_is_rejected_before_the_command_runs(tmp_path: Path) -> None:
    marker = tmp_path / "ran"
    script = tmp_path / "fake-manim"
    script.write_text(f"#!/bin/sh\ntouch {shlex.quote(str(marker))}\n")
    script.chmod(0o755)
    settings = Settings(
        environment="test",
        video_manim_command=str(script),
        video_media_dir=tmp_path / "media",
    )
    unsafe = (
        "import os\nfrom manim import *\nclass AceFlowScene(Scene):\n"
        "    def construct(self):\n        os.system('true')\n"
    )
    with pytest.raises(SourceValidationError):
        await SubprocessRenderer(settings).render(unsafe, timeout_seconds=10, quality="low")
    assert not marker.exists()


def test_render_environment_is_scrubbed(tmp_path: Path) -> None:
    env = _clean_env(tmp_path)
    assert env["HOME"] == str(tmp_path)
    assert env["TMPDIR"] == str(tmp_path / "tmp")
    assert "ACEFLOW_LLM_API_KEY" not in env
    assert "ACEFLOW_DATABASE_URL" not in env


def test_renderer_selection_rejects_unsafe_test_fallbacks() -> None:
    with pytest.raises(RenderError, match="not allowed in production"):
        StubRenderer(Settings(environment="production"))
    with pytest.raises(RenderError, match="ACEFLOW_VIDEO_RENDERER_URL"):
        ServiceRenderer(Settings(environment="test", video_renderer="service"))


def test_video_generation_renders_clips_and_serves_playback(
    client: TestClient, settings: Settings
) -> None:
    graph_id, llm, _owner = _publish_video_graph(client)
    concept = _concept(client, graph_id)

    missing = client.get(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    assert missing.status_code == 404

    started = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    assert started.status_code == 202, started.text
    project = started.json()
    assert project["status"] == "queued"
    assert project["plan_job_id"]

    duplicate = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    assert duplicate.status_code == 202, duplicate.text
    assert duplicate.json()["id"] == project["id"]

    _drain(client, llm=llm)

    latest = client.get(f"/api/videos/{project['id']}")
    assert latest.status_code == 200, latest.text
    body = latest.json()
    assert body["status"] == "ready"
    assert body["concept_id"] == concept["id"]
    assert len(body["clips"]) == 2
    assert [clip["position"] for clip in body["clips"]] == [0, 1]
    assert all(clip["status"] == "succeeded" for clip in body["clips"])
    assert all(clip["playback_url"] for clip in body["clips"])

    played = client.get(body["clips"][0]["playback_url"])
    assert played.status_code == 200
    assert played.headers["content-type"].startswith("video/mp4")
    assert played.content == FIXTURE.read_bytes()

    ranged = client.get(body["clips"][0]["playback_url"], headers={"Range": "bytes=0-9"})
    assert ranged.status_code in {200, 206}
    if ranged.status_code == 206:
        assert len(ranged.content) == 10

    # A second app instance against the same SQLite file and media directory
    # proves that clips survive an API restart.
    with TestClient(create_app(settings)) as restarted:
        login = restarted.post(
            "/api/auth/login",
            json={"email": "video-owner@example.com", "password": "correct horse battery staple"},
        )
        assert login.status_code == 200, login.text
        persisted = restarted.get(f"/api/videos/{project['id']}")
        assert persisted.status_code == 200, persisted.text
        persisted_file = restarted.get(body["clips"][0]["playback_url"])
        assert persisted_file.status_code == 200
        assert persisted_file.content == FIXTURE.read_bytes()

    # Another account cannot read the project or its clip bytes.
    owner_cookie = client.cookies.get("aceflow_session")
    assert owner_cookie
    register(client, "video-intruder@example.com")
    assert client.get(f"/api/videos/{project['id']}").status_code == 404
    assert client.get(body["clips"][0]["playback_url"]).status_code == 404
    client.cookies.set("aceflow_session", owner_cookie)
    assert client.get(f"/api/videos/{project['id']}").status_code == 200


def test_partial_failure_keeps_successful_clips_and_retry_finishes_project(
    client: TestClient,
) -> None:
    graph_id, llm, _owner = _publish_video_graph(client)
    concept = _concept(client, graph_id)
    started = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    assert started.status_code == 202, started.text
    project_id = started.json()["id"]

    assert run_next_job(client, llm=llm) is True  # plan
    _drain(client, llm=llm, renderer=SecondRenderFails())

    partial = client.get(f"/api/videos/{project_id}").json()
    assert partial["status"] == "partial"
    succeeded = [clip for clip in partial["clips"] if clip["status"] == "succeeded"]
    failed = [clip for clip in partial["clips"] if clip["status"] == "failed"]
    assert len(succeeded) == 1
    assert len(failed) == 1
    assert "synthetic render failure" in (failed[0]["error"] or "")
    assert client.get(succeeded[0]["playback_url"]).status_code == 200

    retried = client.post(f"/api/videos/{project_id}/clips/{failed[0]['id']}/retry")
    assert retried.status_code == 202, retried.text
    assert retried.json()["status"] == "generating"
    _drain(client, llm=llm, renderer=AlwaysRenders())

    finished = client.get(f"/api/videos/{project_id}").json()
    assert finished["status"] == "ready"
    assert all(clip["status"] == "succeeded" for clip in finished["clips"])
    retried_clip = next(clip for clip in finished["clips"] if clip["id"] == failed[0]["id"])
    assert retried_clip["playback_url"]
    assert client.get(retried_clip["playback_url"]).status_code == 200


def test_retry_rejects_successful_clip_and_stale_project_key(client: TestClient) -> None:
    graph_id, llm, _owner = _publish_video_graph(client)
    concept = _concept(client, graph_id)
    started = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    project_id = started.json()["id"]
    _drain(client, llm=llm)

    body = client.get(f"/api/videos/{project_id}").json()
    clip = body["clips"][0]
    response = client.post(f"/api/videos/{project_id}/clips/{clip['id']}/retry")
    assert response.status_code == 409
    assert "failed clip" in response.json()["detail"]

    regenerate = client.post(f"/api/videos/{project_id}/regenerate")
    assert regenerate.status_code == 202, regenerate.text
    assert regenerate.json()["id"] != project_id
    # The old project remains readable while the new one is active.
    assert client.get(f"/api/videos/{project_id}").status_code == 200


def test_video_metadata_is_owned_and_plan_job_is_persisted(client: TestClient) -> None:
    graph_id, llm, _owner = _publish_video_graph(client)
    concept = _concept(client, graph_id)
    started = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    project_id = started.json()["id"]

    session = client.app.state.session_factory()
    try:
        project = session.get(VideoProject, project_id)
        assert project is not None
        assert project.owner_id is not None
        assert project.graph_id == graph_id
        assert project.graph_version_id
        assert project.plan_job_id
        job = session.get(Job, project.plan_job_id)
        assert job is not None and job.type == "video.plan"
    finally:
        session.close()

    assert run_next_job(client, llm=llm) is True
    _drain(client, llm=llm)

    session = client.app.state.session_factory()
    try:
        project = session.get(VideoProject, project_id)
        assert project is not None
        clips = list(session.query(VideoClip).filter(VideoClip.project_id == project_id))
        assert len(clips) == 2
        assert all(clip.manim_source.startswith("from manim import *") for clip in clips)
        assert all(clip.output_filename and clip.output_bytes for clip in clips)
        media = Path(client.app.state.settings.video_media_dir)
        directory = media / project.owner_id / project.id
        assert all(
            (directory / clip.output_filename).is_file() for clip in clips if clip.output_filename
        )
    finally:
        session.close()


def test_render_jobs_are_not_claimed_by_an_api_only_worker(client: TestClient) -> None:
    graph_id, llm, _owner = _publish_video_graph(client)
    concept = _concept(client, graph_id)
    started = client.post(f"/api/graphs/{graph_id}/concepts/{concept['id']}/video")
    assert started.status_code == 202
    assert run_next_job(client, llm=llm) is True

    # The API worker role claims planning but never Manim rendering.
    assert (
        run_next_job(
            client,
            llm=llm,
            job_types=["graph.generate", "video.plan"],
        )
        is False
    )
    assert run_next_job(client, llm=llm) is True
    assert run_next_job(client, llm=llm) is True
    assert run_next_job(client, llm=llm) is False
