# AceFlow progress

Updated: 2026-11-30

## Phase 0 — foundation

### Done

- [x] New repository at `aceflow/` with `main` branch.
- [x] `docs/architecture.md`: two-layer data model, job flow, trust boundaries,
      threat model, LLM roles, auth, tracing, bounds, Phase 0 scope.
- [x] Backend package with FastAPI app factory, settings, SQLAlchemy engine,
      Alembic config, and migration `0001_initial`.
- [x] `/api/health` checks the database with `SELECT 1`; OpenAPI is served.
- [x] `users`, `sessions`, `jobs` tables; job claim/lease/retry/dead-letter.
- [x] Worker entrypoint `python -m app.worker` with `ping` handler and
      `--once` / `--max-jobs` bounds.
- [x] `LLMClient`, deterministic `FakeLLMClient`, OpenAI-compatible `httpx`
      client, Pydantic validation, JSONL traces with hashes and previews.
- [x] argon2id password hashing and opaque session-token helpers.
- [x] Next.js 16 App Router + TypeScript strict + Tailwind 4 + Geist shell.
- [x] Runtime health card reads the real API; no fabricated status.
- [x] `python -m app.worker` entrypoint (shim over `app.jobs.worker`); verified
      with a real queued `ping` job.
- [x] pytest, Vitest, Playwright, ruff, CI workflow, docker-compose files,
      Makefile, `.env.example`, README, real-run screenshot.
- [x] Initial git commit (see `git log`).

### Verification actually run

| Command | Result |
| --- | --- |
| `cd backend && uv sync --python 3.12` | passed |
| `cd backend && uv run ruff check .` | passed |
| `cd backend && uv run pytest` | **18 passed** |
| `cd backend && uv run alembic upgrade head` (temp DB) | passed |
| `cd backend && uv run alembic check` | "No new upgrade operations detected" |
| `cd frontend && npm run typecheck` | passed |
| `cd frontend && npm run lint` | passed (0 errors) |
| `cd frontend && npm run test` | **2 passed** |
| `cd frontend && npm run build` | passed (Next.js 16.4.6) |
| `npm run test:e2e` | **1 passed** (web + API on port 8010) |
| `make setup` | passed (uv sync, npm installs, Alembic, Playwright) |
| `make build` | passed |
| `make test` | passed (backend + frontend + E2E) |
| `make dev API_PORT=8010 WEB_PORT=3010` | API + web + worker started |
| enqueue `ping` then worker | job `succeeded`, result `{"pong": ...}` |
| fresh clone + `make setup` | passed |
| fresh clone + `make test` | passed (18 backend, 2 frontend, 1 E2E) |
| fresh clone + `make build` | passed |
| `make eval` | exits 2 with "not implemented until Phase 7" |

### Not run / incomplete

- **Docker:** `docker` is not installed on this machine. `docker compose
  build`, `docker compose up`, and container health checks were **not run**.
  The compose file and Dockerfiles are unverified here.
- **Real LLM provider:** no API key was used. The real client is tested only
  against an `httpx.MockTransport`; no live provider call was made.
- **Auth endpoints/UI:** primitives only; no login/registration routes yet.
- **Phase 1–8:** not started. No syllabus has been processed, no graph exists,
  no learner model, no quiz, no Manim render, no eval results.
- **CI:** workflow written but not executed on GitHub from this machine. Its
  compose-build job has therefore not run either.
- **Screenshot:** `docs/screenshots/phase0-home.png` was captured from a real
  production Next.js server with the real FastAPI health endpoint running. It is
  not a mock; it is also not evidence of Phase 1+ features.

### Known local constraint

Port 8000 is occupied by an unrelated local process (`python -m http.server`).
Playwright therefore starts the API on port 8010 and injects
`NEXT_PUBLIC_API_URL=http://127.0.0.1:8010`. Manual `make dev` still uses 8000;
if that port is busy, set `ACEFLOW_PORT` / run uvicorn on another port and set
`NEXT_PUBLIC_API_URL` accordingly.

### Next gate

Phase 1 only, after review: pasted/PDF syllabus ingestion, source spans,
Analyst proposals, DAG/provenance validation, graph editor API, and tests
including injection text inside a syllabus.
