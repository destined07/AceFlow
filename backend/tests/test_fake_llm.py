from __future__ import annotations

import json

import pytest
from pydantic import BaseModel, Field

from app.llm import FakeLLMClient, LLMConfigurationError, Message
from app.tracing import TraceLogger


class Answer(BaseModel):
    answer: str
    confidence: float = Field(ge=0, le=1)


async def test_fake_llm_returns_validated_structured_output(tracer: TraceLogger) -> None:
    client = FakeLLMClient({"Answer": {"answer": "42", "confidence": 0.9}}, tracer=tracer)
    result = await client.complete_structured(
        [Message(role="user", content="What is the answer?")],
        Answer,
        operation="test.answer",
    )
    assert isinstance(result.parsed, Answer)
    assert result.parsed.answer == "42"
    assert result.usage.estimated is True
    assert result.model == "fake-deterministic-v1"


async def test_fake_llm_is_deterministic_and_traced(tracer: TraceLogger) -> None:
    client = FakeLLMClient({"Answer": {"answer": "42", "confidence": 0.9}}, tracer=tracer)
    first = await client.complete_structured([Message(role="user", content="same")], Answer)
    second = await client.complete_structured([Message(role="user", content="same")], Answer)
    assert first.parsed == second.parsed

    records = [
        json.loads(line)
        for path in tracer.trace_dir.glob("*.jsonl")
        for line in path.read_text().splitlines()
    ]
    assert len(records) == 2
    assert records[0]["kind"] == "llm_call"
    assert records[0]["schema"] == "Answer"
    assert "input_sha256" in records[0]
    assert "same" not in json.dumps(records[0]["metadata"])


async def test_fake_llm_rejects_invalid_payload() -> None:
    client = FakeLLMClient({"Answer": {"answer": "42", "confidence": 2.0}})
    with pytest.raises(Exception, match="confidence"):
        await client.complete_structured([Message(role="user", content="x")], Answer)


async def test_fake_llm_requires_a_registered_schema() -> None:
    client = FakeLLMClient({})
    with pytest.raises(LLMConfigurationError, match="Answer"):
        await client.complete_structured([Message(role="user", content="x")], Answer)
