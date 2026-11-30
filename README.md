# AceFlow

**Plan, Visualise, and Ace.**

AceFlow turns a syllabus into a reviewable, prerequisite-aware concept graph.
It extracts the structure, validates it in code, and lets you explore concepts
with their source provenance. Teaching, quizzes, and mastery recommendations are
future work; the concept graph is the central object today.

> **Status: Phase 2 — interactive concept graph and learning workspace.** The
> Phase 1 ingestion/review pipeline is intact, and published graphs are now
> explorable through `/graphs/[graphId]` with top-down DAG layout, topic group
> collapse, search, filtering, relationship highlighting, an on-demand concept
> inspector, and dedicated `/learn/[graphId]/[conceptId]` pages backed by
> syllabus provenance. A reserved, isolated **Try demo** workspace lets
> evaluators exercise the authenticated flow without signing up. No learner
> state, quizzes, mastery, recommendations, Manim, or eval results are claimed
> yet.

![AceFlow demo graph](frontend/public/images/demo-graph.png)

*Published graph preview from the isolated demo workspace. Solid edges show
hierarchy; dashed edges show prerequisites.*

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

The curriculum graph is owner-scoped structure. The learner overlay is private:
mastery, evidence events, review schedule, and completion. They are never the
same table. Sharing and collaborative editing are not implemented.

## Implemented now

| Area | Implemented | Evidence |
| --- | --- | --- |
| Backend | FastAPI app factory, `/api/health`, CORS, bounded config | `backend/tests/test_health.py` |
| Database | SQLAlchemy models + Alembic `0001_initial` / `0002_phase1` / `0003_demo_principal` | `uv run alembic upgrade head` |
| Auth | Registration/login/logout with argon2id and httpOnly session cookies | `backend/tests/test_phase1_api.py` |
| Guided demo | Reserved demo principal, seeded synthetic graph, isolated data, reset/exit, global header CTAs | `backend/tests/test_demo_mode.py`, `tests/e2e/demo.spec.ts` |
| Ingestion | Pasted text and text-based PDF extraction with page-level provenance, size/page/time bounds | `backend/tests/test_phase1_ingest.py` |
| Worker | Claim/lease/retry/complete loop, `ping` and `graph.generate` handlers | `backend/tests/test_jobs.py`, `test_phase1_api.py` |
| LLM | `LLMClient`, deterministic `FakeLLMClient`, OpenRouter-compatible client | `backend/tests/test_fake_llm.py`, `test_openai_compat.py` |
| Trust | Strict proposal schemas, deterministic DAG/hierarchy/span validation, prompt-injection tests, redacted traces | `backend/tests/test_phase1_validation.py`, `test_phase1_api.py` |
| Graph | Versioned draft/published graphs, review, editing, immutable published versions, owner isolation | `backend/tests/test_phase1_api.py` |
| Published reads | Owner-scoped published graph, concept search/filter, and concept detail with provenance and navigation | `backend/tests/test_phase2_api.py` |
| Web | Next.js App Router, Tailwind, Geist, runtime health card, `/studio` review, `/graphs` exploration, `/learn` concept pages | `frontend` build, Vitest, Playwright |
| CI | Backend, frontend, E2E, compose build jobs | `.github/workflows/ci.yml` |

Not yet implemented: learner model, lesson explanations, quizzes, tutoring,
recommendations, Manim, assessments, revision scheduling, analytics, eval report,
packaging, sharing/collaborative editing.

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
- Studio: <http://localhost:3000/studio>
- Published graphs: <http://localhost:3000/graphs>
- Guided demo: choose **Try demo** in the header (no signup required)
- API docs: <http://localhost:8000/docs>
- Health: <http://localhost:8000/api/health>

The default LLM provider is `fake`, so local development and CI are
deterministic and network-free. To use OpenRouter, copy `.env.example` to
`.env` and set, server-side only:

```
ACEFLOW_LLM_PROVIDER=openai_compatible
ACEFLOW_LLM_BASE_URL=https://openrouter.ai/api/v1
ACEFLOW_LLM_MODEL=openai/gpt-4o-mini
ACEFLOW_LLM_API_KEY=<your key>
```

Never expose the key to the browser or commit `.env`. Restart the API and the
worker after changing provider settings.

## Deployment

For a public single-host deployment with HTTPS, persistent SQLite, and a
background worker, follow [`docs/deployment.md`](docs/deployment.md). It uses
the existing Docker Compose stack with a same-origin Caddy reverse proxy and a
named volume shared by the API and worker. Do not deploy this SQLite setup to
ephemeral/serverless hosting or scale it across multiple API/worker processes.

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

- Docker is not installed on the development machine used locally, so
  `docker compose build/up` was **not run** locally. CI validates the compose
  configuration, builds the images, starts the stack, and smoke-tests health.
- Local port 8000 was occupied by an unrelated process; the Playwright suite
  runs the API on port 8010 to keep the test hermetic.
- Only text-based PDFs are supported. Scanned PDFs fail explicitly; OCR is not
  in Phase 1.
- No learner state, tutoring, quizzes, recommendations, Manim, sharing, or eval
  results. `eval/` is a Phase 7 deliverable; `make eval` exits with a clear
  "not implemented" message rather than printing invented numbers.

## Evaluation

Not run. Phase 7 will add `eval/run.py`, `eval/REPORT.md`, BKT recovery
simulations, hand-labeled edge precision, question review exports, Manim render
statistics, grounding rate, latency, and cost. Results will be copied into this
README only after they exist.
