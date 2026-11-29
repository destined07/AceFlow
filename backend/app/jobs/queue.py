"""DB-backed job queue.

SQLite uses a single-statement claim; Postgres uses SKIP LOCKED. The table is
the source of truth, so a crashed worker's lease can be reclaimed.
"""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..models import Job, utcnow

CLAIM_SQL = """
UPDATE jobs
SET status = 'running',
    attempts = attempts + 1,
    lease_until = :lease,
    updated_at = :now
WHERE id = (
    SELECT id FROM jobs
    WHERE status = 'queued' AND run_after <= :now
    ORDER BY created_at ASC
    LIMIT 1
)
RETURNING id, type, payload, attempts, max_attempts
"""

CLAIM_SQL_POSTGRES = """
UPDATE jobs
SET status = 'running',
    attempts = attempts + 1,
    lease_until = :lease,
    updated_at = :now
WHERE id = (
    SELECT id FROM jobs
    WHERE status = 'queued' AND run_after <= :now
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
)
RETURNING id, type, payload, attempts, max_attempts
"""


def enqueue_job(
    session: Session,
    job_type: str,
    payload: dict[str, Any] | None = None,
    *,
    run_after=None,
    max_attempts: int = 3,
    idempotency_key: str | None = None,
) -> Job:
    if idempotency_key:
        existing = session.query(Job).filter(Job.idempotency_key == idempotency_key).one_or_none()
        if existing is not None:
            return existing

    job = Job(
        type=job_type,
        payload=payload or {},
        max_attempts=max_attempts,
        run_after=run_after or utcnow(),
        idempotency_key=idempotency_key,
    )
    session.add(job)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        if idempotency_key:
            existing = (
                session.query(Job).filter(Job.idempotency_key == idempotency_key).one_or_none()
            )
            if existing is not None:
                return existing
        raise
    session.refresh(job)
    return job


def claim_job(engine: Engine, *, lease_seconds: int = 60) -> dict[str, Any] | None:
    now = utcnow()
    lease = now + timedelta(seconds=lease_seconds)
    sql = CLAIM_SQL_POSTGRES if engine.dialect.name == "postgresql" else CLAIM_SQL
    with engine.begin() as connection:
        row = connection.execute(text(sql), {"now": now, "lease": lease}).mappings().first()
    if row is None:
        return None
    payload = row["payload"]
    if isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except json.JSONDecodeError:
            payload = {}
    return {
        "id": row["id"],
        "type": row["type"],
        "payload": payload or {},
        "attempts": row["attempts"],
        "max_attempts": row["max_attempts"],
    }


def complete_job(engine: Engine, job_id: str, result: dict[str, Any] | None = None) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                """
                UPDATE jobs
                SET status = 'succeeded', result = :result, error = NULL,
                    lease_until = NULL, updated_at = :now
                WHERE id = :id
                """
            ),
            {"id": job_id, "result": json.dumps(result or {}), "now": utcnow()},
        )


def fail_job(engine: Engine, job_id: str, error: str, *, retryable: bool = True) -> str:
    """Record a failure and return the resulting status (queued/failed)."""
    now = utcnow()
    with engine.begin() as connection:
        row = (
            connection.execute(
                text("SELECT attempts, max_attempts FROM jobs WHERE id = :id"), {"id": job_id}
            )
            .mappings()
            .first()
        )
        if row is None:
            return "missing"
        should_retry = retryable and row["attempts"] < row["max_attempts"]
        status = "queued" if should_retry else "failed"
        run_after = now + timedelta(seconds=min(60, 2 ** max(0, row["attempts"] - 1)))
        connection.execute(
            text(
                """
                UPDATE jobs
                SET status = :status,
                    error = :error,
                    lease_until = NULL,
                    run_after = :run_after,
                    updated_at = :now
                WHERE id = :id
                """
            ),
            {
                "id": job_id,
                "status": status,
                "error": error[:4000],
                "run_after": run_after,
                "now": now,
            },
        )
    return status


def requeue_expired(engine: Engine) -> int:
    now = utcnow()
    with engine.begin() as connection:
        result = connection.execute(
            text(
                """
                UPDATE jobs
                SET status = CASE
                        WHEN attempts >= max_attempts THEN 'failed'
                        ELSE 'queued'
                    END,
                    lease_until = NULL,
                    run_after = :now,
                    error = COALESCE(error, 'worker lease expired'),
                    updated_at = :now
                WHERE status = 'running'
                  AND lease_until IS NOT NULL
                  AND lease_until < :now
                """
            ),
            {"now": now},
        )
    return int(result.rowcount or 0)
