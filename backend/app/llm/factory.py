"""Build the configured LLM client."""

from __future__ import annotations

from ..config import Settings, get_settings
from ..tracing import TraceLogger
from .base import LLMClient, LLMConfigurationError
from .demo import build_fake_graph_response
from .fake import FakeLLMClient
from .openai_compat import OpenAICompatibleClient


def build_llm_client(
    settings: Settings | None = None, tracer: TraceLogger | None = None
) -> LLMClient:
    settings = settings or get_settings()
    if settings.llm_provider == "fake":
        # Imported lazily: the video planner depends on ``llm.base``, so a
        # module-level import here would close an import cycle.
        from ..video.demo import build_fake_video_plan

        return FakeLLMClient(
            {
                "ProposedGraph": build_fake_graph_response,
                "VideoPlan": build_fake_video_plan,
            },
            tracer=tracer,
        )
    if settings.llm_provider == "openai_compatible":
        if not settings.llm_base_url:
            raise LLMConfigurationError("ACEFLOW_LLM_BASE_URL is required for the real provider")
        return OpenAICompatibleClient(
            base_url=settings.llm_base_url,
            api_key=settings.llm_api_key,
            model=settings.llm_model,
            timeout_seconds=settings.llm_timeout_seconds,
            max_tokens=settings.llm_max_tokens,
            strict_json_schema=settings.llm_strict_json_schema,
            tracer=tracer,
        )
    raise LLMConfigurationError(f"unknown LLM provider: {settings.llm_provider}")
