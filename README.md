# AceFlow

**Plan, Visualise, and Ace.**

AceFlow turns a syllabus into a prerequisite-aware concept graph, teaches each
concept, and recommends what to learn or revise next from evidence of mastery.
The concept graph is the central object. Completion is not mastery.

> **Status: Phase 0 — foundation.** The API, worker, LLM boundary, frontend
> shell, and tests exist. Syllabus ingestion and the graph start in Phase 1.
> No learning metrics or eval results are claimed yet.

![AceFlow Phase 0 home](docs/screenshots/phase0-home.png)

*Real local run: Next.js production server + FastAPI on port 8010. The health
card reads `/api/health`; it is not a mock.*

## Why this shape

A syllabus is not a course. It is a claim about structure: units, topics,
prerequisites, and outcomes. AceFlow makes that structure explicit, then keeps a
separate, per-user record of what the student has actually evidenced.

```mermaid
flowchart LR
    S[Syllabus PDF / text] --> A[Syllabus Analyst]
    A -->|validated proposals| G[Curriculum graph]
    G --> T[Tutor / Assessor / Visualizer]
    T -->|evidence| L[Learner overlay]
    L --> P[Deterministic Planner]
    P -->|next concept / revision| S2[Student]
    G --> W[Next.js graph + concept pages]
    L --> W
```

The curriculum graph is shared structure. The learner overlay is private:
mastery, evidence events, review schedule, and completion. They are never the
same table.

## Phase 0 includes

| Area | Implemented | Evidence |
| --- | --- | --- |
| Backend | FastAPI app factory, `/api/health`, CORS, config | `backend/tests/test_health.py` |
| Database | SQLAlchemy models + Alembic `0001_initial` for users, sessions, jobs | `uv run alembic upgrade head` |
| Worker | Claim/lease/retry/complete loop, `ping` handler | `backend/tests/test_jobs.py` |
| LLM | `LLMClient`, deterministic `FakeLLMClient`, OpenAI-compatible client | `backend/tests/test_fake_llm.py`, `test_openai_compat.py` |
| Trust | argon2id + session-token primitives, trace redaction by hash/preview | `test_security.py`, `test_fake_llm.py` |
| Web | Next.js App Router, Tailwind, Geist, runtime health card | `frontend` build, Playwright |
| CI | Backend, frontend, E2E, compose build jobs | `.github/workflows/ci.yml` |

Not in Phase 0: auth endpoints, PDF ingestion, concept graph, graph editor,
learner model, quizzes, Manim, assessments, eval report, packaging.

## Quick start

Requirements: Python 3.12, `uv`, Node 20+, npm. Docker is optional and only
needed for the compose profile / Phase 5 rendering.

```bash
git clone <your-remote> aceflow
cd aceflow
make setup
make dev
```

Open:

- Web: <http://localhost:3000>
- API docs: <http://localhost:8000/docs>
- Health: <http://localhost:8000/api/health>

The default LLM provider is `fake`, so local development is deterministic and
network-free. To use a real OpenAI-compatible provider, copy `.env.example` to
`.env` and set `ACEFLOW_LLM_PROVIDER=openai_compatible` plus base URL, model, and
key. Do not commit `.env`.

## Commands

```bash
make setup       # uv sync, npm install, migration, Playwright browser
make test        # backend + frontend + Playwright
make lint        # ruff + eslint
make build       # import backend, build Next.js
make dev         # API + worker + web
make migrate     # Alembic upgrade head
make eval        # intentionally not implemented until Phase 7
```

Individual suites:

```bash
cd backend && uv run pytest
cd frontend && npm run test
npm run test:e2e
```

## Data model and safety

Read [`docs/architecture.md`](docs/architecture.md) for the full contract:

- curriculum graph vs learner overlay, with target tables and invariants;
- job state machine and lease/retry semantics;
- trust boundaries and a threat model;
- LLM role contracts and validation;
- auth/session rules, trace privacy, and hard bounds.

Two rules matter more than the rest:

1. **LLM output is a proposal.** Schema validation, DAG checks, provenance
   resolution, and answer-key checks happen in code before storage.
2. **Uploaded documents are untrusted.** Text is quoted data, the Analyst has no
   tools, and generated code never runs outside the sandbox.

## Repository layout

```
aceflow/
  backend/        FastAPI app, SQLAlchemy models, Alembic, worker, tests
  frontend/       Next.js App Router + Tailwind + Geist
  worker/         worker entrypoint notes (implementation in backend/app/jobs)
  eval/           Phase 7 evaluation harness (not implemented)
  tests/          cross-stack Playwright E2E
  docs/           architecture and decisions
  docker-compose.yml
  Makefile
  PROGRESS.md
```

## Current limitations

- Docker is not installed on the development machine used for Phase 0, so
  `docker compose build/up` and the compose services were **not run** locally.
  The compose files are written but unverified here.
- Local port 8000 was occupied by an unrelated process; the Playwright suite
  runs the API on port 8010 to keep the test hermetic.
- No authentication endpoints yet. The primitives exist and are tested; the
  graph and learner data do not.
- No eval results. `eval/` is a Phase 7 deliverable; `make eval` exits with a
  clear "not implemented" message rather than printing invented numbers.

## Evaluation

Not run. Phase 7 will add `eval/run.py`, `eval/REPORT.md`, BKT recovery
simulations, hand-labeled edge precision, question review exports, Manim render
statistics, grounding rate, latency, and cost. Results will be copied into this
README only after they exist.
