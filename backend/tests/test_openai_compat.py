from __future__ import annotations

import json

import httpx
import pytest
from pydantic import BaseModel, Field

from app.llm import LLMResponseError, Message, OpenAICompatibleClient


class Proposal(BaseModel):
    title: str
    confidence: float = Field(ge=0, le=1)


def _client(handler: httpx.MockTransport) -> OpenAICompatibleClient:
    return OpenAICompatibleClient(
        base_url="http://fake-llm.local/v1",
        model="test-model",
        api_key="test-key",
        http_client=httpx.AsyncClient(transport=handler),
    )


async def test_parses_fenced_json_and_usage() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer test-key"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": '```json\n{"title": "Limits", "confidence": 0.8}\n```'}}
                ],
                "usage": {"prompt_tokens": 12, "completion_tokens": 8},
            },
        )

    client = _client(httpx.MockTransport(handler))
    result = await client.complete_structured([Message(role="user", content="propose")], Proposal)
    assert result.parsed.title == "Limits"
    assert result.usage.prompt_tokens == 12
    assert result.usage.estimated is False


async def test_rejects_non_json_content() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200, json={"choices": [{"message": {"content": "not json"}}]}
        )
    )
    client = _client(transport)
    with pytest.raises(LLMResponseError, match="JSON"):
        await client.complete_structured([Message(role="user", content="x")], Proposal)


async def test_rejects_schema_invalid_content() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": json.dumps({"title": "x", "confidence": 3})}}]
            },
        )
    )
    client = _client(transport)
    with pytest.raises(LLMResponseError, match="validation"):
        await client.complete_structured([Message(role="user", content="x")], Proposal)
