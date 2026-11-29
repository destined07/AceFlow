"""Provider-agnostic structured LLM interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Literal, TypeVar

from pydantic import BaseModel, Field

from ..tracing import TraceLogger, digest_text, preview_text

T = TypeVar("T", bound=BaseModel)


class LLMError(RuntimeError):
    """Base class for LLM failures."""


class LLMConfigurationError(LLMError):
    """The selected provider is missing required configuration."""


class LLMResponseError(LLMError):
    """The provider returned content that could not be validated."""


class Message(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=500_000)


class LLMUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated: bool = False


class LLMResult[T: BaseModel](BaseModel):
    parsed: T
    model: str
    latency_ms: float
    usage: LLMUsage = Field(default_factory=LLMUsage)
    raw_text: str = ""


class LLMClient(ABC):
    """Every role talks to the model through this interface.

    Implementations must validate `schema` before returning. Callers may rely
    on `result.parsed` being a valid Pydantic model.
    """

    @abstractmethod
    async def complete_structured(
        self,
        messages: list[Message],
        schema: type[T],
        *,
        operation: str = "llm.complete",
        temperature: float = 0.0,
        max_tokens: int | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> LLMResult[T]:
        raise NotImplementedError

    def _trace(
        self,
        tracer: TraceLogger | None,
        *,
        operation: str,
        model: str,
        schema: type[BaseModel],
        input_text: str,
        output_text: str,
        latency_ms: float,
        usage: LLMUsage,
        metadata: dict[str, Any] | None,
    ) -> None:
        if tracer is None:
            return
        # Syllabus generation marks its input as sensitive. Hashes remain useful
        # for correlation, but no document text or quoted output is previewed.
        sensitive = bool((metadata or {}).get("sensitive"))
        preview = "[redacted]" if sensitive else None
        tracer.log(
            {
                "kind": "llm_call",
                "operation": operation,
                "model": model,
                "schema": schema.__name__,
                "latency_ms": round(latency_ms, 2),
                "prompt_tokens": usage.prompt_tokens,
                "completion_tokens": usage.completion_tokens,
                "usage_estimated": usage.estimated,
                "input_sha256": digest_text(input_text),
                "input_preview": preview if preview is not None else preview_text(input_text),
                "output_sha256": digest_text(output_text),
                "output_preview": preview if preview is not None else preview_text(output_text),
                "metadata": metadata or {},
            }
        )


def estimate_tokens(text: str) -> int:
    """Deterministic, clearly-labelled estimate for fake/test usage only."""
    return max(1, len(text) // 4)
