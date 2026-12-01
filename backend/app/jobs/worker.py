"""Separate worker process for DB-backed jobs."""

from __future__ import annotations

import argparse
import asyncio
import json
import time
from typing import Any
from uuid import uuid4

from ..config import Settings, get_settings
from ..db import create_db_engine, create_session_factory, init_db
from ..graph.validation import GraphValidationError
from ..llm import build_llm_client
from ..llm.base import LLMClient
from ..tracing import TraceLogger, digest_text, preview_text
from ..video.render import VideoRenderer, build_renderer
from .context import JobContext
from .handlers import HANDLERS
from .queue import claim_job, complete_job, fail_job, requeue_expired


def _payload_preview(job_type: str, payload: dict[str, Any]) -> str:
    # Graph titles are user input; keep them out of trace previews.
    if job_type == "graph.generate":
        safe = {key: ("[redacted]" if key == "title" else value) for key, value in payload.items()}
        payload = safe
    return preview_text(json.dumps(payload, ensure_ascii=False, sort_keys=True))


def _build_context(
    engine,
    tracer: TraceLogger,
    settings: Settings,
    llm: LLMClient,
    job_id: str = "",
    renderer: VideoRenderer | None = None,
) -> JobContext:
    return JobContext(
        engine=engine,
        session_factory=create_session_factory(engine),
        llm=llm,
        settings=settings,
        tracer=tracer,
        job_id=job_id,
        renderer=renderer,
    )


async def process_one(
    engine,
    tracer: TraceLogger,
    worker_id: str,
    *,
    llm: LLMClient | None = None,
    settings: Settings | None = None,
    renderer: VideoRenderer | None = None,
    job_types: list[str] | tuple[str, ...] | None = None,
) -> bool:
    """Claim and process one job. Returns False when the queue is empty."""
    settings = settings or get_settings()
    llm = llm or build_llm_client(settings, tracer)
    job = claim_job(
        engine,
        lease_seconds=settings.job_lease_seconds,
        job_types=job_types if job_types is not None else settings.worker_job_type_list,
    )
    if job is None:
        return False

    started = time.perf_counter()
    tracer.log(
        {
            "kind": "job_started",
            "worker_id": worker_id,
            "job_id": job["id"],
            "job_type": job["type"],
            "attempt": job["attempts"],
            "payload_sha256": digest_text(json.dumps(job["payload"], sort_keys=True)),
            "payload_preview": _payload_preview(job["type"], job["payload"]),
        }
    )
    claim_token = job["claim_token"]
    handler = HANDLERS.get(job["type"])
    if handler is None:
        fail_job(
            engine,
            job["id"],
            f"unknown job type: {job['type']}",
            retryable=False,
            claim_token=claim_token,
        )
        tracer.log(
            {
                "kind": "job_failed",
                "worker_id": worker_id,
                "job_id": job["id"],
                "job_type": job["type"],
                "error": "unknown job type",
                "latency_ms": round((time.perf_counter() - started) * 1000, 2),
            }
        )
        return True

    context = _build_context(engine, tracer, settings, llm, job["id"], renderer=renderer)
    try:
        result = await handler(job["payload"], context)
    except GraphValidationError as exc:
        error = json.dumps(exc.as_dict(), ensure_ascii=False)
        status = fail_job(engine, job["id"], error, retryable=False, claim_token=claim_token)
        tracer.log(
            {
                "kind": "job_failed",
                "worker_id": worker_id,
                "job_id": job["id"],
                "job_type": job["type"],
                "status": status,
                "error": "graph_validation_failed",
                "latency_ms": round((time.perf_counter() - started) * 1000, 2),
            }
        )
        return True
    except Exception as exc:
        status = fail_job(
            engine, job["id"], f"{type(exc).__name__}: {exc}", claim_token=claim_token
        )
        tracer.log(
            {
                "kind": "job_failed",
                "worker_id": worker_id,
                "job_id": job["id"],
                "job_type": job["type"],
                "status": status,
                "error": f"{type(exc).__name__}: {exc}",
                "latency_ms": round((time.perf_counter() - started) * 1000, 2),
            }
        )
        return True

    complete_job(engine, job["id"], result, claim_token=claim_token)
    tracer.log(
        {
            "kind": "job_succeeded",
            "worker_id": worker_id,
            "job_id": job["id"],
            "job_type": job["type"],
            "latency_ms": round((time.perf_counter() - started) * 1000, 2),
            "result_preview": preview_text(json.dumps(result, sort_keys=True)),
        }
    )
    return True


async def run_worker(*, once: bool = False, max_jobs: int | None = None) -> int:
    settings = get_settings()
    engine = create_db_engine(settings.database_url)
    if settings.auto_create_tables:
        init_db(engine)
    tracer = TraceLogger(settings.trace_dir)
    llm = build_llm_client(settings, tracer)
    job_types = settings.worker_job_type_list
    renderer = build_renderer(settings) if (not job_types or "video.render" in job_types) else None
    worker_id = f"worker-{uuid4()}"
    processed = 0
    try:
        while True:
            requeue_expired(engine)
            did_work = await process_one(
                engine,
                tracer,
                worker_id,
                llm=llm,
                settings=settings,
                renderer=renderer,
                job_types=job_types,
            )
            if did_work:
                processed += 1
                if max_jobs is not None and processed >= max_jobs:
                    break
                continue
            if once:
                break
            await asyncio.sleep(settings.job_poll_seconds)
    finally:
        engine.dispose()
    return processed


def main() -> None:
    parser = argparse.ArgumentParser(description="AceFlow worker")
    parser.add_argument("--once", action="store_true", help="drain at most one job and exit")
    parser.add_argument("--max-jobs", type=int, default=None, help="bound total jobs processed")
    args = parser.parse_args()
    processed = asyncio.run(run_worker(once=args.once, max_jobs=args.max_jobs))
    print(f"worker processed {processed} job(s)")


if __name__ == "__main__":
    main()
