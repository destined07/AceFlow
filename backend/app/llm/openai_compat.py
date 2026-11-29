"""OpenAI-compatible chat-completions client.

Works with OpenAI and with local/proxy servers exposing the same endpoint.
No SDK is used; httpx keeps the dependency surface small and lets tests inject
a mock transport.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, ValidationError

from ..tracing import TraceLogger
from .base import (
    LLMClient,
    LLMConfigurationError,
    LLMResponseError,
    LLMResult,
    LLMUsage,
    Message,
    estimate_tokens,
)

T = TypeVar("T", bound=BaseModel)

_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def extract_json_object(text: str) -> dict[str, Any]:
    cleaned = _FENCE_RE.sub("", text.strip()).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise LLMResponseError("response did not contain a JSON object")
    try:
        value = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as exc:
        raise LLMResponseError(f"invalid JSON in model response: {exc.msg}") from exc
    if not isinstance(value, dict):
        raise LLMResponseError("model response JSON must be an object")
    return value


class OpenAICompatibleClient(LLMClient):
    def __init__(
        self,
        *,
        base_url: str,
        model: str,
        api_key: str | None = None,
        timeout_seconds: float = 30.0,
        max_tokens: int = 1200,
        strict_json_schema: bool = True,
        tracer: TraceLogger | None = None,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        if not base_url:
            raise LLMConfigurationError("ACEFLOW_LLM_BASE_URL is required")
        if not model:
            raise LLMConfigurationError("ACEFLOW_LLM_MODEL is required")
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds
        self.max_tokens = max_tokens
        self.strict_json_schema = strict_json_schema
        self.tracer = tracer
        self._http_client = http_client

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
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [message.model_dump() for message in messages],
            "temperature": temperature,
            "max_tokens": max_tokens or self.max_tokens,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": schema.__name__,
                    "schema": schema.model_json_schema(),
                    "strict": self.strict_json_schema,
                },
            },
        }
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        started = time.perf_counter()
        try:
            if self._http_client is not None:
                response = await self._http_client.post(
                    f"{self.base_url}/chat/completions",
                    headers=headers,
                    json=payload,
                    timeout=self.timeout_seconds,
                )
            else:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    response = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers=headers,
                        json=payload,
                    )
            response.raise_for_status()
        except httpx.HTTPError as exc:
            raise LLMResponseError(f"LLM request failed: {exc}") from exc

        latency_ms = (time.perf_counter() - started) * 1000
        try:
            body = response.json()
            content = body["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise LLMResponseError("malformed chat-completions response") from exc
        if not isinstance(content, str):
            raise LLMResponseError("chat-completions content must be a string")

        raw = extract_json_object(content)
        try:
            parsed = schema.model_validate(raw)
        except ValidationError as exc:
            raise LLMResponseError(f"model output failed {schema.__name__} validation") from exc

        usage_raw = body.get("usage") or {}
        usage = LLMUsage(
            prompt_tokens=int(usage_raw.get("prompt_tokens", 0)),
            completion_tokens=int(usage_raw.get("completion_tokens", 0)),
            estimated=not bool(usage_raw),
        )
        if usage.estimated:
            input_text = "\n".join(message.content for message in messages)
            usage = LLMUsage(
                prompt_tokens=estimate_tokens(input_text),
                completion_tokens=estimate_tokens(content),
                estimated=True,
            )

        self._trace(
            self.tracer,
            operation=operation,
            model=self.model,
            schema=schema,
            input_text="\n".join(message.content for message in messages),
            output_text=content,
            latency_ms=latency_ms,
            usage=usage,
            metadata=metadata,
        )
        return LLMResult[T](
            parsed=parsed,
            model=self.model,
            latency_ms=latency_ms,
            usage=usage,
            raw_text=content,
        )
