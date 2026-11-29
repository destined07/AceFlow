# Test layers

| Layer | Location | What it proves |
| --- | --- | --- |
| Backend unit/integration | `backend/tests/` | API contract, auth/owner isolation, ingestion bounds, strict proposal schemas, deterministic graph validation, versioning, queue claim/retry, fake and OpenAI-compatible LLM parsing, argon2, trace redaction |
| Frontend unit | `frontend/src/**/*.test.ts` | API client request/response behavior and pure utilities |
| Cross-stack E2E | `tests/e2e/` | Real FastAPI + Next.js workflow: auth, syllabus ingestion, generation job, graph review, editing, publish, and immutability |

All automated tests use the deterministic `FakeLLMClient` by default. No test
calls a paid or external model. Playwright starts the web app, API, and worker
with a temporary provider override. The separate live OpenRouter demo is a
manual check recorded in `PROGRESS.md`; it is not part of CI.
