# AceFlow progress

Updated: 2026-12-01

## Concept video generation — Manim pipeline

Status: implementation complete and verified locally. This replaces the earlier
video placeholder with a real plan → render → persist → playback pipeline while
leaving the curriculum schema, auth, demo isolation, job queue, and learner
routes intact.

### Done

- [x] Owner-scoped `VideoProject` / `VideoClip` tables, migration
      `0004_video_generation`, and API models. Projects pin the owner, graph,
      graph version, concept, plan job, status, and errors; clips pin position,
      teaching content, Manim source, render status, attempts, output file, and
      errors.
- [x] `video.plan` uses the configured LLM to produce a structured `VideoPlan`
      with 1–6 coherent clips. Source is AST-validated against an allowlist
      (Manim, `math`, NumPy) and a denylist for files, processes, network,
      introspection, LaTeX, images, and module-level code.
- [x] One independent `video.render` job per clip with retry-specific
      idempotency keys. Render failures are stored on the clip without raising,
      so successful clips survive a sibling failure; project status becomes
      `partial`, and retrying only the failed clip can finish the project. The
      job allows one automatic retry for a crashed worker, not for a
      deterministic Manim failure.
- [x] MP4s are written atomically under
      `<media>/<owner>/<project>/<clip>.mp4`; SQLite stores relative filenames
      and metadata. Playback is an owner-scoped `FileResponse` with Range
      support. A second app instance against the same DB and media directory
      serves the same clips after restart.
- [x] Explicit `POST /regenerate` and `POST /clips/{id}/retry` endpoints, active
      project deduplication via a nullable unique key, and 404s for foreign
      users on both metadata and bytes.
- [x] Concept dialog now fetches existing projects, generates, polls active
      work, shows per-clip progress and errors, plays one clip or the successful
      sequence, retries a failed clip, regenerates, and reopens persisted work.
- [x] Render isolation: a dedicated Manim renderer image and Compose service on
      an internal-only network, no database or media mount, read-only rootfs,
      tmpfs `/tmp`, dropped capabilities, `no-new-privileges`, and CPU/memory/
      PID limits. The API image remains Manim-free; a separate render worker
      claims only `video.render`. Local development uses a resource-limited
      subprocess with a scrubbed environment and a documented limitation that
      it is not a hard security boundary.
- [x] Deterministic stub renderer for tests/E2E, with a real fixture MP4; the
      stub is rejected in production.
- [x] Docker Compose media volume, renderer token configuration, worker role
      split, `.env.example`, deployment docs, architecture docs, and README
      updates.

### Verification actually run

| Command | Result |
| --- | --- |
| `cd backend && uv run ruff check .` | passed |
| `cd backend && uv run ruff format --check .` | passed |
| `cd backend && uv run pytest` | **91 passed** |
| `cd backend && uv run alembic upgrade head` (temp DB) | passed through `0004_video_generation` |
| `cd backend && uv run alembic check` (temp DB) | "No new upgrade operations detected" |
| `cd backend && uv run alembic downgrade base` (temp DB) | passed |
| Real local Manim render via `SubprocessRenderer` | passed; **78,218-byte** valid MP4 |
| Real renderer service over HTTP with token auth | passed; unauthorized **401**, authorized **200**, **39,989-byte** valid MP4 |
| `npm --prefix frontend run lint` | passed |
| `npm --prefix frontend run typecheck` | passed |
| `npm --prefix frontend run test` | **26 passed** |
| `npm --prefix frontend run build` | passed (all learner, review, and video routes) |
| `npm run test:e2e` | **4 passed**, including generation → progress → per-clip playback → sequence → revisit |
| `docker compose config` / image build | **not run**: Docker and Caddy binaries are absent on this machine |

### Not run / incomplete

- Docker/Compose/Caddy runtime validation is still unavailable locally. CI
  builds the API, renderer, web images and starts the stack; that result must be
  checked in CI rather than claimed here.
- No audio track or narration voice-over; the plan stores narration text, while
  clips are silent Manim animations.
- The local subprocess renderer is not a security boundary for hostile code.
  Production must use the isolated renderer service.

## Learner-flow redesign — Phase 2 UI

Status: implementation complete and verified. This is a UI and flow pass on the
Phase 2 gate. The schema, migrations, auth, APIs, demo isolation, and published
graph reads are unchanged.

### Done

- [x] Minimal `/studio` entry: “What do you want to learn?”, optional title,
      pasted syllabus or text-based PDF, one **Generate learning map** action,
      and a plain reading/building state.
- [x] Generated and published maps open at `/graphs/[graphId]` with a flat,
      top-down DAG of equal-size cards: unit, topic, and concept ranks, multiple
      prerequisites, solid hierarchy edges, and dashed accepted-prerequisite
      edges. Search, unit filter, fit, zoom, pan, and focus are preserved.
- [x] Clicking a card opens an in-map concept panel with overview provenance,
      subtopics, prerequisite/dependent navigation, previous/next, local done
      ticks, **Open full learning page**, and an easy return to the map. The
      graph viewport is preserved.
- [x] `/learn/[graphId]/[conceptId]` remains directly loadable and refresh-safe,
      with the same recorded content and relationship navigation.
- [x] **Generate video** was an honest placeholder in this pass. It has since
      been replaced by the concept-video pipeline recorded at the top of this
      file.
- [x] Review, editing, validation, publishing, and new-draft creation moved to
      the secondary `/studio/review/[graphId]` route. Only drafts link there.
- [x] Light, calm visual system replaces the dark emerald/gold theme, including
      landing page, header, map cards, concept view, review panels, and error
      states.
- [x] Mobile layout fits the whole map first; search or tap opens a readable
      full-width concept drawer. A window-width change refits the map instead of
      restoring an offscreen desktop viewport.
- [x] Playwright specs rewritten for the new learner journey, including the
      honest video dialog, secondary review route, publish/draft cycle, demo
      isolation/reset, and a 390×844 mobile drawer.

### Verification actually run

| Command | Result |
| --- | --- |
| `cd backend && uv run ruff check .` | passed |
| `cd backend && uv run ruff format --check .` | passed |
| `cd backend && uv run pytest` | **63 passed** |
| `npm --prefix frontend run lint` | passed |
| `npm --prefix frontend run typecheck` | passed |
| `npm --prefix frontend run test` | **25 passed** |
| `npm --prefix frontend run build` | passed (`/`, `/graphs`, `/graphs/[graphId]`, `/learn/[graphId]/[conceptId]`, `/studio`, `/studio/review/[graphId]`) |
| `npm run test:e2e` | **4 passed** (landing, generation/review/publish, published learning journey, demo + mobile drawer) |

### Not run / incomplete

- Docker is still unavailable locally, so compose/Caddy runtime checks were not
  run here.
- No video renderer, lesson generation, server-side learner state, quizzes,
  mastery, or recommendations were added.
- The `demo-graph-light.png` landing preview was recaptured from the light demo
  map at 1440×921; it is a real screenshot, not a mock.

## Follow-up — short pasted syllabi

- [x] A deliberate pasted topic list is accepted from 20 characters
      (`ACEFLOW_MIN_PASTED_CHARS`). Text-based PDFs still require 80 extracted
      characters, so scans and empty files keep the explicit "no usable text"
      error, and the two failure messages now distinguish the source.
- [x] Added unit/API coverage for a short topic list and the short-text error.
- [x] Verified: backend `ruff`/`pytest` (**65 passed**), frontend lint,
      typecheck, Vitest (**25 passed**), production build, and Playwright
      (**4 passed**).

## Phase 2 — interactive concept graph and learning workspace

Status: implementation complete and verified. Stopping at the Phase 2 gate;
Phase 3 requires explicit authorization.

### Done

- [x] Owner-scoped `GET /api/graphs/{graph_id}/published` always reads the
      published version, even after a new draft is created and edited.
- [x] Owner-scoped concept search, module filtering, and single-concept detail
      endpoints. Detail returns only published data: description, module context,
      original source span/page, accepted prerequisites and dependents with edge
      rationale/provenance, graph position, and sibling previous/next links.
- [x] Stable 404s for unpublished graphs, foreign graphs, unknown modules,
      missing/malformed concept ids, and incomplete relationships; bounded search
      limits and no new learner-state tables.
- [x] `GraphExplorer` on `/graphs/[graphId]`: React Flow pan/zoom, fit, reset,
      focus selected concept, directional hierarchy/prerequisite edges, search,
      module filtering, node selection, related-concept highlighting, clear
      state, and a working link to the dedicated concept page.
- [x] `/learn/[graphId]/[conceptId]`: direct URL and refresh support, syllabus
      evidence, why the concept exists as recorded in the graph, prerequisite and
      dependent navigation, module position, previous/next links, related
      concepts, and return to the graph with the concept selected.
- [x] No fabricated explanations, metrics, progress, or learning content; all
      displayed text and relationships come from the published graph API.
- [x] 5 backend Phase 2 tests, 5 new frontend unit tests, and a real-API
      Playwright journey covering login → published graph → search → select →
      learning page → prerequisite navigation → return to graph.

### Verification actually run

| Command | Result |
| --- | --- |
| `cd backend && uv run ruff check .` | passed |
| `cd backend && uv run ruff format --check .` | passed |
| `cd backend && uv run pytest` | **50 passed** |
| `cd backend && uv run alembic upgrade head` (temp DB) | passed |
| `cd backend && uv run alembic check` | "No new upgrade operations detected" |
| `cd backend && uv run alembic downgrade base` (temp DB) | passed |
| `npm --prefix frontend run lint` | passed |
| `npm --prefix frontend run typecheck` | passed |
| `npm --prefix frontend run test -- --run` | **17 passed** |
| `npm --prefix frontend run build` | passed (`/`, `/studio`, `/graphs`, `/graphs/[graphId]`, `/learn/[graphId]/[conceptId]`) |
| `npm run test:e2e` | **3 passed** (home + Phase 1 studio + Phase 2 learning journey) |

### Not run / incomplete

- Docker remains unavailable locally; compose/build checks were not run.
- Postgres was not exercised locally; these checks used SQLite.
- Live OpenRouter was not re-run in Phase 2; the key remains server-side in the
  gitignored root `.env` and is never sent to the browser.
- Phase 3+ features are explicitly out of scope: lesson explanations, quizzes,
  tutoring, mastery/BKT, recommendations, revision scheduling, analytics,
  Manim, and conversational learning.

## Phase 1 — syllabus ingestion and concept graphs

Status: implementation complete and verified; Phase 2 builds on this commit.

### Done

- [x] Bounded pasted-text and text-based PDF ingestion with page-level
      normalized provenance; empty, scanned, non-PDF, oversized, and slow
      documents are rejected with actionable errors.
- [x] Strict Pydantic `ProposedGraph` schema. Every proposal remains a proposal;
      structural checks happen in application code.
- [x] Deterministic validator for unique ids, references, self-edges, cycles,
      hierarchy/orphans/depth, source-span resolution, HTML/executable content,
      and graph size limits. Invalid items are reported, never silently dropped.
- [x] `graph.generate` background job; ingestion and extraction stay bounded
      synchronous operations. Worker handlers receive context (engine, LLM,
      settings, tracer, job id).
- [x] Owner-scoped documents, graphs, jobs, and spans. Frontend-supplied owner
      ids are never trusted.
- [x] Auth endpoints with argon2id passwords, opaque session tokens, httpOnly
      SameSite cookies, registration/login/logout/me.
- [x] Draft creation, editing, validation, publish, immutable published
      versions, and new-draft-on-edit. Publishing requires reviewed prerequisites.
- [x] Traces redact syllabus-derived prompts and outputs; graph titles are
      redacted from job previews; only hashes and metadata are recorded for
      generation calls. Wildcard CORS origins are rejected at startup.
- [x] Client-supplied FK ids are validated before flush, and completion/failure
      updates are guarded by the active job claim so a stale worker cannot
      overwrite a newer attempt.
- [x] Alembic `0002_phase1` with SQLite-compatible batch alter and a tested
      downgrade path.
- [x] 45 backend tests covering PDF extraction/provenance, invalid and oversized
      documents, schema validation, duplicate ids, invalid refs, self-edges,
      cycles, invalid hierarchy, spans, verbatim-markup provenance, prompt
      injection, tracing redaction, hardened cookies/CORS, persisted job claim
      guards, persistence/versioning, owner isolation, draft/publish, and the
      end-to-end FakeLLMClient workflow.

### Verification actually run

| Command | Result |
| --- | --- |
| `cd backend && uv run ruff check .` | passed |
| `cd backend && uv run ruff format --check .` | passed |
| `cd backend && uv run pytest` | **45 passed** |
| `cd backend && uv run alembic upgrade head` (temp DB) | passed |
| `cd backend && uv run alembic check` | "No new upgrade operations detected" |
| `cd backend && uv run alembic downgrade base` (temp DB) | passed |
| `npm --prefix frontend run lint` | passed |
| `npm --prefix frontend run typecheck` | passed |
| `npm --prefix frontend run test -- --run` | **12 passed** |
| `npm --prefix frontend run build` | passed (`/`, `/studio`) |
| `npm run test:e2e` | **2 passed** (home + real Phase 1 workflow) |
| fake-provider smoke: text ingest → generate → validate → publish gate | passed; publish correctly blocked until edge review |
| live OpenRouter demo (server-side key, bounded syllabus) | job `succeeded`; 8 nodes / 2 edges; validation clean; published v1; title redacted and key absent from traces |

### Live demo record

- Provider: OpenRouter OpenAI-compatible endpoint, `openai/gpt-4o-mini`, configured
  only in the gitignored root `.env`.
- Input: a 384-character synthetic linear-algebra/probability/optimization
  syllabus; no real paid document was sent.
- Result: generated graph validated with 8 nodes and 2 prerequisites, all editor
  checks passed, prerequisites accepted, version 1 published. The client-supplied
  title marker and provider key were absent from traces; LLM input/output were
  redacted, while intentional provenance quotes remained in the owner-scoped
  graph API and UI. A shorter synthetic probe that produced no `concept` nodes
  was correctly rejected by validation and persisted no graph.

### Not run / incomplete

- Docker remains unavailable on this machine; compose/build checks are still not run.
- Live OpenRouter was exercised manually once with synthetic text; it is not part
  of CI and no provider key is tracked.
- Phase 2 is complete above; Phase 3+ features remain out of scope here: learner
  state, tutoring, quizzes, BKT/mastery, recommendations, Manim, revision
  scheduling, analytics, sharing.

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
if that port is busy, run `make dev API_PORT=8010`; the Makefile sets both
uvicorn's port and `NEXT_PUBLIC_API_URL`.

### Next gate

Phase 1 only, after review: pasted/PDF syllabus ingestion, source spans,
Analyst proposals, DAG/provenance validation, graph editor API, and tests
including injection text inside a syllabus.
