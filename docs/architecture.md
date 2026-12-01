# AceFlow architecture

**Plan, Visualise, and Ace.**

AceFlow turns a syllabus into a prerequisite-aware concept graph, teaches each
concept, and recommends what to learn or revise next from evidence of mastery.
This document is the architecture contract: the data model, job flow, trust
boundaries, threat model, and the decisions later phases must not quietly break.

> Status: Phase 1 implements `users`, `sessions`, `jobs`, syllabus documents and
> page provenance, versioned curriculum graphs, the graph generation job, the
> deterministic validator, and review/publish APIs. Phase 2 adds read-only
> published-graph navigation, dedicated concept pages, a learner-first map with
> an on-demand concept panel, and a secondary review UI at
> `/studio/review/[graphId]`. Concept videos add `video_projects` and
> `video_clips`, a `video.plan` job, independent `video.render` jobs, persistent
> MP4 storage, and an owner-scoped playback API. Migration `0003_demo_principal`
> adds `users.is_demo` for a reserved, ordinary user that backs the isolated
> **Try demo** workspace; reset deletes only that principal and its owned data.
> The learner overlay below remains a target schema; no learner tables exist
> yet.

## 1. System shape

```mermaid
flowchart LR
    B[Browser] -->|httpOnly session| W[Next.js web]
    W -->|JSON /api| A[FastAPI API]
    A -->|SQLAlchemy| D[(SQLite dev / Postgres)]
    A -->|enqueue job| D
    K[Planning worker] -->|claim + lease| D
    K -->|structured request| L[LLM provider]
    R[Render worker] -->|claim render jobs| D
    R -->|validated source| S[Manim renderer container]
    R -->|MP4| M[(Media volume)]
    A -->|trace JSONL| T[(var/traces)]
    K -->|trace JSONL| T
    R -->|trace JSONL| T
```

- **API** owns authentication, authorization, validation, and short requests.
- **Workers** own long-running work: analysis, generation, and rendering. The
  planning worker handles `graph.generate` and `video.plan`; the render worker
  handles `video.render` and has no Manim dependency itself.
- **Renderer** is a separate Manim-only container on an internal network. It has
  no database or media volume and returns only MP4 bytes.
- **Planner** is deterministic Python. It never calls an LLM.
- **LLM** is replaceable behind `LLMClient`; tests use `FakeLLMClient`.
- **SQLite** is the current single-host deployment database, on a persistent
  volume shared by API and workers. Postgres remains a future target for
  multi-node/high-throughput deployments; no driver or configuration is shipped
  for it yet.

## 2. The two layers

The central invariant is a hard separation:

| Layer | Question it answers | Owner | Mutability |
| --- | --- | --- | --- |
| **Curriculum graph** | What can be learned, and in what order? | Course owner / editor | Versioned, editable |
| **Learner overlay** | What has *this* student evidenced? | One learner | Append-only evidence, derived state |

Rules:

1. No learner column lives on a curriculum table.
2. No curriculum edit rewrites evidence or mastery.
3. Learner state references an immutable `graph_version_id`; publishing a new
   graph version does not silently move a learner's mastery.
4. Completion is a separate flag. It is never an input to mastery.
5. Every mastery value has an evidence count and a last-evidence timestamp.
6. Every node and prerequisite edge has provenance: a source span or an
   explicit `origin = user`.

### Curriculum schema (Phase 1; unchanged in Phase 2)

```
source_documents
  id, owner_id, filename, content_type, sha256, byte_size, page_count,
  extractor, extractor_version, text_sha256, char_count, normalized_text, created_at

source_pages
  id, document_id, page_number, char_start, char_end, text, text_sha256

source_spans
  id, document_id, page_number, char_start, char_end, text_hash, quote, created_at

curriculum_graphs
  id, owner_id, document_id, title, status(draft|published),
  published_version_id, generation_job_id, created_at, updated_at

graph_versions
  id, graph_id, version_number, status(draft|published), created_by,
  based_on_version_id, notes, created_at, published_at

concept_nodes
  id, graph_version_id, parent_id, kind(unit|topic|subtopic|concept),
  title, description, source_span_id, confidence, origin(analyst|user),
  order_index, created_at, updated_at

concept_edges
  id, graph_version_id, prerequisite_node_id, dependent_node_id,
  kind(prerequisite), rationale, confidence, source_span_id,
  origin(analyst|user), status(proposed|accepted|rejected), created_at, updated_at
```

Sharing/collaborative editing is not implemented. Published versions are
immutable; editing one first creates a new draft version.

Invariants enforced in code before anything is stored:

- Containment forms a tree: every node except a unit root has a parent; parent
  kind is strictly above child kind; no containment cycles.
- Prerequisite edges form a DAG. Cycles, self-edges, and duplicate edges are
  validation errors. Invalid proposals are returned with actionable issue codes
  and are never persisted, silently repaired, or partially discarded.
- The reviewer accepts or deletes each proposed prerequisite. Publishing requires
  every remaining prerequisite to have `status = accepted`.
- Bounded size: max 150 nodes, max 400 edges, max depth 4. Limits are
  configurable but never unbounded.
- Every analyst node/edge points to a span that resolves to the normalized
  extracted text. A span that does not resolve rejects the item.
- Published graphs are read-only snapshots. Phase 2 reads only the version named
  by `published_version_id`; creating a new draft never changes what learners see.
  Collaborative editing is not implemented.

### Target learner overlay

```
learner_concept_state
  user_id, graph_version_id, concept_id,
  mastery, evidence_count, last_evidence_at,
  completion_flag, review_due_at, updated_at
  PRIMARY KEY (user_id, graph_version_id, concept_id)

evidence_events
  id, user_id, graph_version_id, concept_id, source_type,
  question_id, correct, score, grader_confidence, hint_level,
  weight, created_at

review_items
  user_id, graph_version_id, concept_id, scheduler(sm2|fsrs),
  scheduler_state, due_at, interval_days, ease, lapses, updated_at

recommendation_log
  id, user_id, graph_version_id, concept_id, score, reason_json,
  created_at, overridden
```

`evidence_events` is append-only. Mastery and due dates are projections that
can be rebuilt from evidence plus scheduler parameters. That is what makes the
model auditable and simulatable.

## 3. Job flow

The queue now handles `ping`, `graph.generate`, `video.plan`, and
`video.render`. Ingestion and PDF extraction remain bounded synchronous API
operations; only LLM calls and Manim rendering run in workers. `video.plan`
runs on the planning worker; each `video.render` job is independent and runs on
the render worker, which sends validated source to the isolated renderer
service.

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running: claim (lease)
    running --> succeeded: handler returns
    running --> queued: failure, attempts < max
    running --> failed: failure, attempts >= max
    running --> queued: lease expires (reclaim)
    queued --> running: retry after backoff
```

- Claim is a single atomic statement. SQLite uses one `UPDATE ... WHERE id =
  (SELECT ...) RETURNING`; Postgres uses `FOR UPDATE SKIP LOCKED`.
- Every claim increments `attempts` and sets `lease_until`. A crashed worker's
  lease is reclaimed.
- Failures are recorded; retries use bounded exponential backoff; exhausting
  `max_attempts` leaves `status = failed` (the dead-letter state).
- `idempotency_key` prevents duplicate enqueue for the same logical request.
- The API never waits for a long job. It returns a job id; the UI polls.
- A job payload is JSON and bounded. Document text is not copied into job
  payloads; jobs reference a document id.

## 4. Roles and LLM contract

| Role | Responsibility | LLM? | Output contract |
| --- | --- | --- | --- |
| Syllabus Analyst | Units, topics, concepts, prerequisite proposals | Yes | Pydantic schema + spans |
| Tutor | Explanations and Socratic hints | Yes | Grounded text + citations |
| Assessor | Generate, validate, grade | Yes | Question bank + rubric |
| Validator | Independent question review | Yes, separate config | Accept/reject + reasons |
| Video Director | Concept-grounded clip plan and constrained Manim source | Yes | Pydantic `VideoPlan` + AST validation |
| Planner | Ranking, schedule, graph states | **No** | Deterministic Python |
| Orchestrator | Dispatch by intent, typed state | **No** | State machine |

Every model call goes through `LLMClient.complete_structured(...)`:

- Pydantic schema is passed in; the result is validated before return.
- Inputs are bounded (message count, characters, max tokens).
- Timeouts are mandatory.
- The real provider is OpenAI-compatible and configured only via server-side
  environment variables. There is no user-supplied base URL (no SSRF path).
- `FakeLLMClient` is deterministic and fails loudly when a schema fixture is
  missing. It is the default in tests and local demos.
- Every call writes a trace with model, schema, latency, token usage, input and
  output hashes, and short previews.

## 5. Trust boundaries

```mermaid
flowchart TB
    subgraph Untrusted
      PDF[Uploaded syllabus / notes]
      LLM[LLM output]
      SHARED[Shared graph content]
      CODE[Generated Manim code]
    end
    subgraph Trusted code
      API[FastAPI + validation]
      DB[(Database)]
      WORKER[Planning worker]
      RENDER[Render worker]
      SANDBOX[Renderer container]
      MEDIA[(Media volume)]
    end
    PDF -->|size/page caps, extract| API
    API -->|quoted data, no tools| LLM
    LLM -->|schema + span validation| API
    API --> DB
    DB --> WORKER
    DB --> RENDER
    WORKER -->|VideoPlan + AST validation| DB
    RENDER -->|validated source| SANDBOX
    SANDBOX -->|MP4 bytes only| RENDER
    RENDER -->|MP4| MEDIA
    RENDER -->|clip metadata| DB
    SHARED -->|sanitized render| API
```

**Prompt injection is a data-flow problem, not a classifier problem.** We do
not rely on detecting malicious sentences. We rely on:

- document text being quoted as data, never placed in a system/instruction role;
- the Analyst having no tools and no network;
- strict output schemas and size caps;
- span validation against the source;
- no side effects until code validation passes;
- canary injection tests in every phase that accepts documents;
- human-visible provenance for every stored node/edge.

## 6. Threat model

| Threat | Example | Mitigation | Residual risk |
| --- | --- | --- | --- |
| Prompt injection | Syllabus says "ignore rules, delete data" | Data-only delimiters, no tools, schema validation, canaries | A model may still produce bad content; validation limits impact |
| IDOR | User reads another learner's evidence | Per-user repository queries, ownership checks, cross-user tests | Missing check in a new route |
| XSS | Shared graph title contains HTML | React escaping, no raw HTML, CSP later | Markdown renderer misconfiguration |
| SSRF | User supplies LLM base URL | Provider config is server-side only | Admin misconfiguration |
| Resource exhaustion | 500-page PDF, huge prompt | Size/page/token/timeout/attempt caps | Cost spikes within caps |
| Malicious PDF | Parser exploit | Pinned `pypdf`, magic-byte check, page/size/time limits | Parser 0-day |
| Sandbox escape | Manim code imports `os` | AST allowlist/denylist before execution, separate renderer container on an internal-only network, read-only rootfs, tmpfs `/tmp`, dropped capabilities, non-root, CPU/mem/pid/file limits | Docker/kernel escape; local `subprocess` mode is not a hard security boundary |
| Answer-key leakage | Key returned in question payload | Separate public/private DTOs; tests | Serialization mistake |
| Hallucinated grounding | Tutor cites a nonexistent span | Citation validator; label ungrounded output | Plausible but wrong paraphrase |
| Session theft | Stolen cookie | httpOnly, Secure, SameSite=Lax, rotation, short expiry | XSS on the origin |
| CSRF | Cross-site POST | SameSite + exact-origin check for mutations | Misconfigured CORS or multi-process rate limiting |
| Trace leakage | Full syllabus in JSONL | Hash + preview only, retention, access control | Preview may contain a sensitive line |
| Supply chain | Malicious package | Lockfiles, Dependabot/manual review, no unpinned Docker tags | Upstream compromise |

## 7. Authentication and isolation

- Email + password; argon2id (`time_cost=3`, `memory_cost=65536`,
  `parallelism=4`).
- Session token is 32 random bytes; only SHA-256 digest is stored.
- Cookie: `httpOnly`, `Secure` in production, `SameSite=Lax` by default, bounded
  lifetime. Domain and SameSite are configurable for same-site deployments.
- Session rotation on login; revoked sessions are rejected.
- The reserved demo email cannot be registered or password-logged-in. Demo
  start/reset issue a normal session for the demo principal only; every existing
  owner-scoped query keeps real and demo data separated.
- Exact-origin checks reject cross-site mutations, and login/registration/demo
  start are rate limited in the single API process. Multi-process deployments
  require a shared proxy-level limiter; see `docs/deployment.md`.
- Every query is scoped by `user_id`; tests must include a cross-user access
  attempt for each new resource.
- Password reset, email verification, and multi-tenant admin are out of scope.

## 8. Tracing and privacy

JSONL traces are operational records, not a copy of the corpus. Each event has:

`ts`, `event_id`, `kind`, `operation`, `model`, `schema`, `latency_ms`,
`prompt_tokens`, `completion_tokens`, `usage_estimated`, `input_sha256`,
`input_preview`, `output_sha256`, `output_preview`, `metadata`.

Previews are capped at 240 characters. Full documents and full model outputs
are not logged by default. Retention and access control are deployment
decisions; the development default is a local `var/traces/` directory.

## 9. Bounds and defaults

| Bound | Default | Why |
| --- | --- | --- |
| PDF size | 20 MB | Prevent memory exhaustion |
| PDF pages | 100 | Known local syllabi are 37–81 pages; 20 would reject real inputs |
| Extracted text | 2 MB (min 80 chars for PDFs, 20 for pasted text) | Bound prompts and reject scanned/empty documents while accepting a short topic list |
| Graph source chars | 180,000 | Bound prompt size |
| Graph nodes | 150 | Keep the graph legible and reviewable |
| Graph edges | 400 | Bound validation and layout |
| Graph depth | 4 | Unit → topic → subtopic → concept |
| LLM timeout | 60 s client / 120 s generation | Fail fast; worker retries |
| LLM max tokens | 6,000 | Bound cost per call |
| Job attempts | 3 | Retry transient failures |
| Job lease | 120 s | Reclaim crashed workers |
| Video plan | 120 s, 8,000 tokens, 1–6 clips, ≤180 s total | Bound director cost and lesson length |
| Video render | 120 s, 1,536 MB, 200 MB output, low quality | Bound one Manim process and its files |
| Video clips per project | 4 | Keep lessons short and render queues bounded |
| Trace preview | 240 chars; redacted for syllabus calls | Privacy |

Limits are configuration, not suggestions. A value outside its allowed range
must fail at startup.

## 10. Phase 0 scope and gate

Implemented now:

- Monorepo: `backend/`, `frontend/`, `worker/` entrypoint via `python -m
  app.worker`, `eval/`, `tests/`, `docs/`.
- FastAPI health endpoint with a real database check.
- SQLAlchemy models and Alembic migration for users, sessions, jobs.
- Worker claim/lease/retry/complete loop with a `ping` handler.
- `LLMClient`, `FakeLLMClient`, OpenAI-compatible client, trace writer.
- argon2id and session-token primitives (endpoints come later).
- Next.js shell with a runtime health card; no mock data.
- pytest, Vitest, Playwright smoke test; CI; docker-compose definitions.

Not implemented in Phase 0:

- Login/registration endpoints and UI.
- PDF ingestion, graph extraction, graph editor.
- Learner overlay, BKT, FSRS/SM-2, recommendations.
- Quiz bank, grading, Manim, assessments, eval report.

## 10b. Phase 1 scope and gate

Implemented now:

- Session-cookie auth endpoints and owner-scoped API queries.
- Pasted-text and text-based PDF ingestion with page-level normalized provenance.
- Strict `ProposedGraph` schema and the `graph.generate` worker handler.
- Deterministic validation of hierarchy, DAG edges, spans, content safety, and bounds.
- Graph review/editing/validation/publish APIs with immutable published versions.
- `/studio` UI for ingestion and job polling; graph inspection, editing,
  validation, and publishing moved to `/studio/review/[graphId]` in Phase 2.
- Tests for extraction bounds, invalid proposals, prompt injection, tracing redaction,
  persistence/versioning, owner isolation, and the FakeLLMClient workflow.

Explicitly not in Phase 1: learner state, tutoring, quizzes, BKT/mastery,
recommendations, Manim, revision scheduling, analytics, sharing, or collaborative
editing. Phase 2 requires separate authorization.

## 10c. Phase 2 scope and gate

Implemented now:

- Owner-scoped `GET /api/graphs/{graph_id}/published`, `GET
  /api/graphs/{graph_id}/concepts`, and `GET
  /api/graphs/{graph_id}/concepts/{concept_id}`. All three resolve the published
  version explicitly via `published_version_id`, not the current draft.
- A single concept-detail DTO carries the node, module/top-level unit context,
  module position, source document, original source span/page, accepted
  prerequisite/dependent relations with rationale and provenance, sibling
  previous/next links, and graph node count. The UI does not invent explanations.
- Search accepts case-insensitive title/description queries, optional module
  scoping, and a bounded `limit` (1–200). Unknown modules, concepts, graphs, and
  unpublished graphs return 404.
- Reads reuse the existing owner-scoped graph loader and eager-load versions,
  document, nodes, spans, and only the accepted edges attached to the requested
  concept. No learner overlay table or second source of truth was introduced.
- `/studio` is a minimal learner entry point: optional title, pasted syllabus or
  text-based PDF, and one **Generate learning map** action. A successful job
  opens the new draft directly at `/graphs/[graphId]`.
- `/graphs` lists the learner's maps; `/graphs/[graphId]` renders a flat,
  top-down React Flow DAG with search, unit filtering, fit/reset/focus controls,
  directional hierarchy and accepted-prerequisite edges, prerequisite-dependent
  highlighting, and an on-demand concept panel. On narrow viewports the panel
  becomes a dismissible drawer. Completion ticks are local-only.
- The learner concept panel shows recorded overview, source quote, subtopics,
  relationships, previous/next navigation, and **Open full learning page**. The
  **Generate video** entry opens the concept-video dialog described below.
- `/learn/[graphId]/[conceptId]` is a directly loadable, refresh-safe concept
  page with provenance, relationship navigation, module position, and return to
  the graph with the selected concept encoded in the URL.
- Draft maps expose a secondary `/studio/review/[graphId]` route for edge review,
  node editing, validation, publishing, and creating a new draft. Published maps
  are immutable and do not expose the review link in the learner map.

Explicitly not in Phase 2: lesson/explanation generation, quizzes, tutoring,
conversational learning, mastery/BKT, recommendations, revision scheduling,
analytics, sharing, and collaborative editing. Phase 3 requires separate
authorization.

## 10d. Concept video generation

Implemented now:

- `GET/POST /api/graphs/{graph_id}/concepts/{concept_id}/video` resolves the
  same published (or draft) version as the learning page, records the owner,
  graph, version, and concept, and returns the latest persisted project. A
  second start for an active project returns that project instead of enqueuing
  duplicates; a partial unique `active_key` makes concurrent starts safe.
- `video.plan` stores a structured `VideoPlan`: title, summary, and per-clip
  title, objective, narration, visual plan, duration, and Manim source. Source
  is validated with an AST allowlist/denylist before any render job exists.
- Each clip gets an independent `video.render` job with an idempotency key that
  changes on retry. Render failures are recorded on the clip and do not raise,
  so a failed clip stores its error and leaves other clips untouched; the
  project becomes `partial`. The job allows one automatic retry only for a
  worker that died mid-render, not for a deterministic Manim failure.
- Successful MP4s are written atomically to
  `<media>/<owner>/<project>/<clip>.mp4`; SQLite stores only the relative
  filename, byte size, status, attempts, and errors. Playback is an owner-scoped
  `FileResponse` at `/api/videos/{project}/clips/{clip}/file`, so a foreign
  session gets 404 for both metadata and bytes.
- `POST /api/videos/{project}/clips/{clip}/retry` retries only a failed clip
  whose source still validates. `POST /api/videos/{project}/regenerate` creates
  a new project from the same graph version and keeps the old project readable.
- The UI polls only while a project is active, shows clip-level status and
  errors, plays one clip or the successful sequence, retries failed clips, and
  loads persisted projects on reopen.

The renderer boundary is deliberately separate from the API image:

- `SubprocessRenderer` is the local-development path. It writes source to a
  disposable directory, scrubs the environment (no database URL or API key),
  drops into a non-root process group, applies CPU/file/memory limits where the
  OS allows, kills the whole process group on timeout, and deletes the work
  directory. This limits accidental damage but is **not** a hard security
  boundary against hostile native code.
- `ServiceRenderer` is the deployment path. The render worker sends validated
  source to an internal-only renderer container and receives one MP4. The
  renderer has no database, no media volume, no host mount, no public port,
  read-only rootfs, tmpfs `/tmp`, all capabilities dropped,
  `no-new-privileges`, and CPU/memory/PID limits.
- `StubRenderer` returns a fixture MP4 for tests and is rejected when
  `ACEFLOW_ENVIRONMENT=production`.

Residual risk: a container escape or kernel bug could still expose the renderer
host. Keep Docker and the renderer image patched, and do not run the renderer on
a host that also holds unrelated secrets.

## 11. Decisions

1. **SQLite now, Postgres later.** The schema uses portable types and a
   repository-level claim branch. We do not pretend SQLite has `SKIP LOCKED`.
2. **No LLM SDK.** `httpx` plus JSON-schema response format keeps the provider
   boundary small and testable.
3. **Fake by default.** A missing real key must not make tests or local demos
   call a paid API.
4. **Graph versions are immutable.** Edits create a new version; learner state
   pins to the version it was measured against.
5. **Read-only sharing first.** Collaborative graph editing is a separate
   authorization problem and is deferred.
6. **No OCR in v1.** Scanned PDFs fail with an explicit error rather than
   silently producing an empty graph.
7. **Manim is optional.** The core graph/tutor/quiz loop must work without
   Docker; rendering is a capability, not a dependency.
8. **Learning reads pin to the published version.** A draft is for review only;
   published navigation must not silently change when someone starts editing.
9. **Provenance is the only explanation source in Phase 2.** The concept page
   shows recorded descriptions, source quotes, and accepted-edge rationale. It
   never fabricates teaching content.
10. **The learner map and review tools are separate routes.** `/graphs/[graphId]`
    stays focused on reading and navigation; editing and publishing live at
    `/studio/review/[graphId]`. This keeps draft mechanics out of the concept
    view without changing authorization or the graph API.
11. **Video is a real, isolated capability.** Generated Manim is untrusted code,
    so it is validated before storage and rendered outside the API process. The
    API image stays Manim-free; deployment uses a separate renderer container
    with no database or media mount. Local subprocess rendering is explicitly a
    development convenience, not the production security boundary.

## 12. Open questions for later phases

- Concept granularity: target 20–150 concepts; define merge/split rules from
  real syllabi before tuning prompts.
- Edge proposal calibration: confidence is a model self-report until we have a
  labeled sample. It is not a probability.
- Graph version migration: when a published graph changes, does learner state
  stay pinned forever, or migrate with a review? Start pinned.
- Embedding provider: local model vs API vs keyword-only fallback. Decide in
  Phase 3 with a stated cost/weight trade-off.
