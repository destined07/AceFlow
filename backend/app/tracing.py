"""Bounded JSONL tracing.

Traces record operational metadata, not full documents or full model outputs.
Inputs and outputs are represented by hashes and short previews so copyrighted
syllabi and learner notes do not leak into logs by default.
"""

from __future__ import annotations

import hashlib
import json
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4


def digest_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def preview_text(text: str, limit: int = 240) -> str:
    collapsed = " ".join(text.split())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[:limit] + "…"


class TraceLogger:
    def __init__(self, trace_dir: Path | str) -> None:
        self.trace_dir = Path(trace_dir)
        self._lock = threading.Lock()

    @property
    def path(self) -> Path:
        day = datetime.now(UTC).strftime("%Y-%m-%d")
        return self.trace_dir / f"{day}.jsonl"

    def log(self, event: dict[str, Any]) -> None:
        record = {
            "ts": datetime.now(UTC).isoformat(),
            "event_id": str(uuid4()),
            **event,
        }
        line = json.dumps(record, ensure_ascii=False, default=str)
        with self._lock:
            self.trace_dir.mkdir(parents=True, exist_ok=True)
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
