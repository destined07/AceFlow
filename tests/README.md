# Test layers

| Layer | Location | What it proves |
| --- | --- | --- |
| Backend unit/integration | `backend/tests/` | API contract, queue claim/retry, fake and real LLM parsing, argon2 |
| Frontend unit | `frontend/src/**/*.test.ts` | Pure utilities and future component logic |
| Cross-stack E2E | `tests/e2e/` | The Next.js page reads the real FastAPI health endpoint |

All tests use the deterministic `FakeLLMClient` by default. No test calls a
paid or external model. Playwright starts both the web app and the API.
