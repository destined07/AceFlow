"""Job handlers. Later phases register syllabus, quiz, and render jobs here."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from ..models import utcnow

Handler = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


async def handle_ping(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        "pong": str(payload.get("message", "ping")),
        "handled_at": utcnow().isoformat() + "Z",
    }


HANDLERS: dict[str, Handler] = {
    "ping": handle_ping,
}
