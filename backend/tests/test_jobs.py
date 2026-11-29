from __future__ import annotations

import asyncio

from sqlalchemy import Engine, text
from sqlalchemy.orm import sessionmaker

from app.jobs import (
    claim_job,
    complete_job,
    enqueue_job,
    fail_job,
    process_one,
    requeue_expired,
)
from app.models import Job, utcnow
from app.tracing import TraceLogger


def _session(engine: Engine):
    return sessionmaker(bind=engine, expire_on_commit=False)()


def test_enqueue_claim_complete(engine: Engine) -> None:
    session = _session(engine)
    job = enqueue_job(session, "ping", {"message": "hello"}, max_attempts=2)
    assert job.status == "queued"

    claimed = claim_job(engine, lease_seconds=60)
    assert claimed is not None
    assert claimed["id"] == job.id
    assert claimed["payload"] == {"message": "hello"}
    assert claimed["attempts"] == 1

    complete_job(engine, job.id, {"pong": "hello"})
    session.expire_all()
    stored = session.get(Job, job.id)
    assert stored is not None
    assert stored.status == "succeeded"
    assert stored.result == {"pong": "hello"}
    assert claim_job(engine) is None


def test_idempotency_key_returns_existing_job(engine: Engine) -> None:
    session = _session(engine)
    first = enqueue_job(session, "ping", {}, idempotency_key="same")
    second = enqueue_job(session, "ping", {}, idempotency_key="same")
    assert first.id == second.id


def test_failure_retries_then_fails(engine: Engine) -> None:
    session = _session(engine)
    job = enqueue_job(session, "ping", {}, max_attempts=2)

    assert claim_job(engine) is not None
    assert fail_job(engine, job.id, "first failure") == "queued"
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE jobs SET run_after = :now WHERE id = :id"),
            {"now": utcnow(), "id": job.id},
        )

    assert claim_job(engine) is not None
    assert fail_job(engine, job.id, "second failure") == "failed"


def test_expired_lease_is_reclaimed(engine: Engine) -> None:
    session = _session(engine)
    job = enqueue_job(session, "ping", {}, max_attempts=3)
    claimed = claim_job(engine, lease_seconds=-1)
    assert claimed is not None
    assert requeue_expired(engine) == 1
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE jobs SET run_after = :now WHERE id = :id"),
            {"now": utcnow(), "id": job.id},
        )
    assert claim_job(engine) is not None


def test_stale_claim_cannot_overwrite_a_reclaimed_job(engine: Engine) -> None:
    session = _session(engine)
    job = enqueue_job(session, "ping", {}, max_attempts=3)
    stale = claim_job(engine, lease_seconds=-1)
    assert stale is not None
    assert requeue_expired(engine) == 1
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE jobs SET run_after = :now WHERE id = :id"),
            {"now": utcnow(), "id": job.id},
        )
    fresh = claim_job(engine, lease_seconds=60)
    assert fresh is not None
    assert fresh["claim_token"] != stale["claim_token"]

    complete_job(engine, job.id, {"stale": True}, claim_token=stale["claim_token"])
    assert fail_job(engine, job.id, "stale failure", claim_token=stale["claim_token"]) == "stale"

    session.expire_all()
    stored = session.get(Job, job.id)
    assert stored is not None
    assert stored.status == "running"
    assert stored.result is None
    assert "stale failure" not in (stored.error or "")

    complete_job(engine, job.id, {"fresh": True}, claim_token=fresh["claim_token"])
    session.expire_all()
    stored = session.get(Job, job.id)
    assert stored is not None
    assert stored.status == "succeeded"
    assert stored.result == {"fresh": True}


def test_worker_processes_ping(engine: Engine, tracer: TraceLogger) -> None:
    session = _session(engine)
    job = enqueue_job(session, "ping", {"message": "worker"})

    handled = asyncio.run(process_one(engine, tracer, "test-worker"))
    assert handled is True

    session.expire_all()
    stored = session.get(Job, job.id)
    assert stored is not None
    assert stored.status == "succeeded"
    assert stored.result is not None
    assert stored.result["pong"] == "worker"
    assert asyncio.run(process_one(engine, tracer, "test-worker")) is False
