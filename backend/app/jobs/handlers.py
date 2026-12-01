"""Job handlers. Phase 1 adds syllabus graph generation."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from ..graph.analyst import build_repair_messages, generate_proposal
from ..graph.service import load_document, persist_generated_graph
from ..graph.validation import ensure_valid, validate_proposal
from ..models import utcnow
from ..video.jobs import VIDEO_HANDLERS
from .context import JobContext

Handler = Callable[[dict[str, Any], JobContext], Awaitable[dict[str, Any]]]


async def handle_ping(payload: dict[str, Any], _context: JobContext) -> dict[str, Any]:
    return {
        "pong": str(payload.get("message", "ping")),
        "handled_at": utcnow().isoformat() + "Z",
    }


async def handle_graph_generate(payload: dict[str, Any], context: JobContext) -> dict[str, Any]:
    document_id = str(payload.get("document_id", ""))
    owner_id = str(payload.get("owner_id", ""))
    title = payload.get("title")
    if not document_id or not owner_id:
        raise ValueError("generation job is missing document_id or owner_id")

    with context.session_factory() as session:
        document = load_document(session, document_id, owner_id)
        proposal = await generate_proposal(context.llm, document, context.settings)
        issues = validate_proposal(proposal, document, context.settings)
        if issues:
            repair_messages = build_repair_messages(
                document,
                context.settings,
                [issue.to_dict() for issue in issues],
            )
            proposal = await generate_proposal(
                context.llm,
                document,
                context.settings,
                messages=repair_messages,
            )
            issues = validate_proposal(proposal, document, context.settings)
        ensure_valid(issues)
        return persist_generated_graph(
            session,
            document=document,
            owner_id=owner_id,
            title=title if isinstance(title, str) else None,
            proposal=proposal,
            generation_job_id=context.job_id,
            settings=context.settings,
        )


HANDLERS: dict[str, Handler] = {
    "ping": handle_ping,
    "graph.generate": handle_graph_generate,
    **VIDEO_HANDLERS,
}
