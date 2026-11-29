"""Deterministic LLM fake used by every test and by local demos."""

from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any, TypeVar

from pydantic import BaseModel

from ..tracing import TraceLogger
from .base import LLMClient, LLMConfigurationError, LLMResult, LLMUsage, Message, estimate_tokens

T = TypeVar("T", bound=BaseModel)
ResponseValue = dict[str, Any] | BaseModel | Callable[[list[Message]], dict[str, Any]]


class FakeLLMClient(LLMClient):
    """Returns registered responses keyed by Pydantic schema name.

    There is no hidden fallback: an unregistered schema raises, which makes
    missing test fixtures loud rather than silently inventing content.
    """

    def __init__(
        self,
        responses: dict[str, ResponseValue] | None = None,
        *,
        model: str = "fake-deterministic-v1",
        tracer: TraceLogger | None = None,
        latency_ms: float = 0.0,
    ) -> None:
        self.responses = responses or {}
        self.model = model
        self.tracer = tracer
        self.latency_ms = latency_ms
        self.calls: list[dict[str, Any]] = []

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
        response = self.responses.get(schema.__name__)
        if response is None:
            raise LLMConfigurationError(
                f"FakeLLMClient has no response registered for schema {schema.__name__}"
            )

        if callable(response):
            payload = response(messages)
        elif isinstance(response, BaseModel):
            payload = response.model_dump()
        else:
            payload = response

        parsed = schema.model_validate(payload)
        input_text = "\n".join(message.content for message in messages)
        output_text = parsed.model_dump_json()
        usage = LLMUsage(
            prompt_tokens=estimate_tokens(input_text),
            completion_tokens=estimate_tokens(output_text),
            estimated=True,
        )
        self.calls.append(
            {
                "operation": operation,
                "schema": schema.__name__,
                "temperature": temperature,
                "max_tokens": max_tokens,
                "messages": [message.model_dump() for message in messages],
            }
        )
        self._trace(
            self.tracer,
            operation=operation,
            model=self.model,
            schema=schema,
            input_text=input_text,
            output_text=output_text,
            latency_ms=self.latency_ms,
            usage=usage,
            metadata=metadata,
        )
        return LLMResult[T](
            parsed=parsed,
            model=self.model,
            latency_ms=self.latency_ms,
            usage=usage,
            raw_text=output_text,
        )


class SlowFakeLLMClient(FakeLLMClient):
    """Fake with wall-clock latency, used only to exercise timeouts/UI polling."""

    async def complete_structured(self, *args: Any, **kwargs: Any) -> Any:
        time.sleep(0.01)
        return await super().complete_structured(*args, **kwargs)
