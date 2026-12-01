"""DB-backed job queue.

SQLite uses a single-statement claim; Postgres uses SKIP LOCKED. The table is
the source of truth, so a crashed worker's lease can be reclaimed.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta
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
RETURNING id, type, payload, attempts, max_attempts, lease_until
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
RETURNING id, type, payload, attempts, max_attempts, lease_until
"""


def enqueue_job(
    session: Session,
    job_type: str,
    payload: dict[str, Any] | None = None,
    *,
    owner_id: str | None = None,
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
        owner_id=owner_id,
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


def _lease_token(value: datetime | str) -> str:
    """Normalize the DB lease timestamp so it can guard completion updates."""
    if isinstance(value, datetime):
        return value.isoformat(sep=" ", timespec="microseconds")
    return value


def claim_job(
    engine: Engine,
    *,
    lease_seconds: int = 60,
    job_types: list[str] | tuple[str, ...] | None = None,
) -> dict[str, Any] | None:
    now = utcnow()
    lease = now + timedelta(seconds=lease_seconds)
    sql = CLAIM_SQL_POSTGRES if engine.dialect.name == "postgresql" else CLAIM_SQL
    params: dict[str, Any] = {"now": now, "lease": lease}
    if job_types:
        placeholders = []
        for index, job_type in enumerate(job_types):
            key = f"job_type_{index}"
            placeholders.append(f":{key}")
            params[key] = job_type
        sql = sql.replace(
            "WHERE status = 'queued' AND run_after <= :now",
            "WHERE status = 'queued' AND run_after <= :now AND type IN ("
            + ", ".join(placeholders)
            + ")",
        )
    with engine.begin() as connection:
        row = connection.execute(text(sql), params).mappings().first()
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
        "claim_token": _lease_token(row["lease_until"]),
    }


def complete_job(
    engine: Engine,
    job_id: str,
    result: dict[str, Any] | None = None,
    *,
    claim_token: str | None = None,
) -> None:
    """Complete a claimed job; a stale claim cannot overwrite a newer attempt."""
    guard = ""
    if claim_token is not None:
        guard = " AND status = 'running' AND lease_until = :claim"
    params: dict[str, Any] = {
        "id": job_id,
        "result": json.dumps(result or {}),
        "now": utcnow(),
    }
    if claim_token is not None:
        params["claim"] = claim_token
    with engine.begin() as connection:
        connection.execute(
            text(
                f"""
                UPDATE jobs
                SET status = 'succeeded', result = :result, error = NULL,
                    lease_until = NULL, updated_at = :now
                WHERE id = :id{guard}
                """
            ),
            params,
        )


def fail_job(
    engine: Engine,
    job_id: str,
    error: str,
    *,
    retryable: bool = True,
    claim_token: str | None = None,
) -> str:
    """Record a failure and return the resulting status (queued/failed/stale/missing)."""
    now = utcnow()
    guard = ""
    if claim_token is not None:
        guard = " AND status = 'running' AND lease_until = :claim"
    with engine.begin() as connection:
        lookup_params: dict[str, Any] = {"id": job_id}
        if claim_token is not None:
            lookup_params["claim"] = claim_token
        row = (
            connection.execute(
                text(f"SELECT attempts, max_attempts FROM jobs WHERE id = :id{guard}"),
                lookup_params,
            )
            .mappings()
            .first()
        )
        if row is None:
            return "stale" if claim_token is not None else "missing"
        should_retry = retryable and row["attempts"] < row["max_attempts"]
        status = "queued" if should_retry else "failed"
        run_after = now + timedelta(seconds=min(60, 2 ** max(0, row["attempts"] - 1)))
        params: dict[str, Any] = {
            "id": job_id,
            "status": status,
            "error": error[:4000],
            "run_after": run_after,
            "now": now,
        }
        if claim_token is not None:
            params["claim"] = claim_token
        updated = connection.execute(
            text(
                f"""
                UPDATE jobs
                SET status = :status,
                    error = :error,
                    lease_until = NULL,
                    run_after = :run_after,
                    updated_at = :now
                WHERE id = :id{guard}
                """
            ),
            params,
        )
        if not updated.rowcount:
            return "stale"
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
