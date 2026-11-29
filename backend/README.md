# AceFlow backend

FastAPI API plus a separate DB-backed worker. Phase 0 contains:

- `/api/health` with a real database check
- SQLAlchemy models for users, sessions, and jobs
- Alembic migration `0001_initial`
- `LLMClient` interface, deterministic `FakeLLMClient`, and an
  OpenAI-compatible real client (no SDK; `httpx` only)
- JSONL traces with hashes and previews, not full documents
- argon2id password and opaque session-token helpers
- `python -m app.worker` with claim, lease, retry, and dead-letter behavior

## Commands

```bash
uv sync --python 3.12
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000
uv run pytest
uv run ruff check .
```

Run one worker pass:

```bash
uv run python -m app.worker --once
```

The default LLM provider is `fake`. To use a real OpenAI-compatible endpoint,
set `ACEFLOW_LLM_PROVIDER=openai_compatible`, `ACEFLOW_LLM_BASE_URL`,
`ACEFLOW_LLM_MODEL`, and `ACEFLOW_LLM_API_KEY`.
