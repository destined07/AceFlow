# Worker

The worker is a separate process from the API. Its implementation lives in
`backend/app/jobs/worker.py`; this directory is the stable entrypoint location
for deployment-specific wrappers.

```bash
cd backend
uv run python -m app.worker --once
uv run python -m app.worker --max-jobs 10
```

Properties in Phase 0:

- claims one job atomically and sets a lease;
- retries transient failures up to `max_attempts` with bounded backoff;
- marks exhausted jobs `failed` (dead-letter);
- reclaims expired leases;
- writes JSONL traces for started/succeeded/failed jobs;
- handles `ping`; later phases register extraction, graph, quiz, and render jobs.

The Docker image is the backend image; compose overrides the command to
`python -m app.worker`.
