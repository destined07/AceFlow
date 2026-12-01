# AceFlow deployment

This setup is intentionally small: one Docker host, one API process, one
planning worker, one render worker, one isolated Manim renderer, one Next.js
process, and one persistent SQLite/media volume. It keeps the existing FastAPI +
worker + SQLAlchemy/Alembic architecture; no database migration to another
engine is required.

## Hosting requirements

Use a single Linux VPS or Docker host with a persistent local disk and Docker
Compose. Point the public DNS name at that host.

This deployment **does not** target serverless platforms, ephemeral containers,
Docker Swarm/Kubernetes with multiple nodes, or network filesystems. SQLite WAL
needs coherent POSIX file locking on the database, `-wal`, and `-shm` files.
Do not move `aceflow-data` to NFS, SMB, or a macOS/Windows host bind mount.

If your only available platform has ephemeral storage, the smallest necessary
alternative is a small persistent VM with Docker and a local volume. Do not
change the database architecture to make that platform work.

The stack runs one API process, one planning worker, and one render worker. Do
not scale these services. SQLite supports one writer at a time; a future
multi-node/high-throughput deployment would need a separate database design,
which is outside this scope. The renderer service may be restarted
independently, but only one render worker should claim `video.render` jobs
against a given SQLite volume.

## Configuration

Copy `.env.example` to `.env` on the server and set at least:

```dotenv
ACEFLOW_ENVIRONMENT=production
ACEFLOW_CORS_ORIGINS=https://aceflow.example.com
ACEFLOW_DOMAIN=aceflow.example.com
NEXT_PUBLIC_API_URL=
ACEFLOW_LLM_PROVIDER=fake
ACEFLOW_DEMO_MODE=true
```

`NEXT_PUBLIC_API_URL` is **build-time** configuration. Leaving it empty makes
the browser call same-origin `/api/...` paths through Caddy. This is the
recommended setup because session cookies stay same-origin and CORS is not
needed for normal UI traffic. The value in `docker-compose.yml` is a build arg;
setting it only as a runtime `environment` variable would not work.

`ACEFLOW_CORS_ORIGINS` must still be the exact public site origin. Mutation
requests from a browser include an `Origin` header, and the API rejects origins
outside this exact list. Comma-separate multiple exact origins if needed;
wildcards are rejected.

Optional settings:

| Variable | Purpose |
| --- | --- |
| `ACEFLOW_SESSION_TTL_HOURS` | Session lifetime in hours (default `168`). |
| `ACEFLOW_SESSION_COOKIE_NAME` | Cookie name (default `aceflow_session`). |
| `ACEFLOW_SESSION_COOKIE_SAMESITE` | `lax` for same-site use; `none` only for a cross-site API with HTTPS. |
| `ACEFLOW_SESSION_COOKIE_DOMAIN` | Cookie domain when sharing across subdomains. |
| `ACEFLOW_SESSION_COOKIE_SECURE` | Defaults to `true` in production. Keep enabled on HTTPS. |
| `ACEFLOW_DEMO_EMAIL` | Reserved demo account email. |
| `ACEFLOW_LLM_PROVIDER` | `fake` (default) or `openai_compatible`. |
| `ACEFLOW_LLM_BASE_URL` | OpenAI-compatible base URL for a real provider. |
| `ACEFLOW_LLM_MODEL` | Model name. |
| `ACEFLOW_LLM_API_KEY` | Server-side provider key. Never place it in `NEXT_PUBLIC_*`. |
| `ACEFLOW_LLM_TIMEOUT_SECONDS` / `ACEFLOW_LLM_MAX_TOKENS` | Provider bounds. |
| `ACEFLOW_LLM_STRICT_JSON_SCHEMA` | Require strict structured output when supported. |
| `ACEFLOW_BIND_HOST` | Host bind address for API/web ports; `127.0.0.1` by default. |
| `ACEFLOW_VIDEO_RENDERER` | Compose pins this to `service`. `.env`'s `subprocess` value applies only to local `make dev`; `stub` is test-only. |
| `ACEFLOW_VIDEO_RENDERER_TOKEN` | Shared bearer token between the render worker and renderer. Set a long random value in production. |
| `ACEFLOW_VIDEO_MEDIA_DIR` | Persistent MP4 directory; `/data/media` in Compose. |
| `ACEFLOW_VIDEO_RENDER_QUALITY` | `low` (default), `medium`, or `high`. Low keeps render time and file size bounded. |
| `ACEFLOW_VIDEO_RENDER_TIMEOUT_SECONDS` | Per-clip wall-clock limit, default `120`. |
| `ACEFLOW_VIDEO_RENDER_MEMORY_MB` / `ACEFLOW_VIDEO_RENDER_FILE_MB` | Per-process memory and output-size limits. |
| `ACEFLOW_VIDEO_PLAN_TIMEOUT_SECONDS` / `ACEFLOW_VIDEO_PLAN_MAX_TOKENS` | Video-director LLM bounds. |
| `ACEFLOW_VIDEO_MAX_CLIPS` | Maximum clips retained from a plan, default `4`. |

Generate a renderer token with `openssl rand -hex 32` and put it in `.env`. The
renderer is not published on a host port; the token protects it from any other
container that happens to join its internal network.

The Compose file passes backend settings into containers as environment
variables; it does not copy `.env` or API keys into images.

## Deploy

1. Install Docker and Compose on the host.
2. Clone the repository and change into it:
   ```bash
   git clone <your-remote> aceflow
   cd aceflow
   ```
3. Create and edit `.env` as shown above. Keep API keys out of Git.
4. Build and start the stack with the proxy profile:
   ```bash
   docker compose build
   docker compose --profile proxy up -d --wait
   ```
   Caddy obtains HTTPS certificates automatically for `ACEFLOW_DOMAIN`. Ports
   80 and 443 are public; API and web ports stay bound to `127.0.0.1`.
5. Open `https://aceflow.example.com/` and choose **Try demo**. No signup is
   required. The demo uses synthetic data and can be reset from the account
   menu.
6. Check health:
   ```bash
   curl --fail https://aceflow.example.com/api/health
   ```

The API runs `alembic upgrade head` before starting. The workers wait for API
health, so they only start against a migrated database. The API, planning
worker, and render worker mount the same `aceflow-data` volume at `/data`; the
renderer deliberately has no volume and no database access.

`video.plan` jobs run on the planning worker. `video.render` jobs run on the
render worker, which sends validated source to `http://renderer:8100` and writes
the returned MP4 under `/data/media/<owner>/<project>/<clip>.mp4`. The renderer
sits on an internal-only Docker network, runs read-only with a tmpfs `/tmp`,
drops all capabilities, and has CPU, memory, and PID limits. It is still a
container boundary around generated code, not a formally verified sandbox; keep
the renderer image patched and do not give it database credentials, host mounts,
or a public port.

If you already have a trusted reverse proxy, omit `--profile proxy` and route
`/api/*`, `/docs*`, `/openapi.json`, and `/redoc*` to `api:8000`, with all other
paths going to `web:3000`. Keep the API origin HTTPS and set CORS/origin values
to the public site origin.

## What persists

- SQLite database: `/data/aceflow.db` in the `aceflow-data` volume.
- Rendered concept videos: `/data/media` in the same volume, organized by owner
  and project. Clip metadata, source, status, and errors stay in SQLite; the
  MP4 files are retained across restarts and redeploys.
- JSONL traces: `/data/traces` in the same volume.
- Uploaded documents: extracted text, page text, spans, and hashes are stored
  in SQLite, so document records survive restarts and redeploys. The original
  PDF bytes are intentionally discarded after extraction. Retaining originals
  would be a new feature requiring an upload volume.

## Backups and restore

Create a consistent SQLite backup without stopping the app:

```bash
docker compose exec api mkdir -p /data/backups
docker compose exec api python -c "import sqlite3,time,pathlib; p=pathlib.Path('/data/backups')/f'aceflow-{int(time.time())}.db'; s=sqlite3.connect('/data/aceflow.db'); d=sqlite3.connect(p); s.backup(d); d.close(); s.close(); print(p)"
```

Copy the printed file out of the volume with `docker compose cp` and store it
off-host. Back up `/data/media` at the same time as the database: the database
records which clip files belong to which project, and a database restored
without the matching media directory will return 404s for those clips.

```bash
docker compose exec api tar -C /data -czf /data/backups/media.tar.gz media
```

To restore, stop the stack, replace `/data/aceflow.db` with the backup, remove
stale `/data/aceflow.db-wal` and `/data/aceflow.db-shm` files, then start the
stack again. Always test a restore before relying on it.

## Updates

```bash
git pull
docker compose build
docker compose --profile proxy up -d --wait
docker compose exec api python -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/api/health').read().decode())"
```

The API container runs migrations on every start. Because the schema uses
Alembic, avoid running two API containers against the same volume during a
rolling update.

## Operational checks

- `docker compose ps` should show `api`, `worker`, `render-worker`, `renderer`,
  and `web` healthy/up.
- `/api/health` reports database connectivity.
- Job generation requires the workers; if jobs stay queued, check
  `docker compose logs worker`. If clips stay queued or fail with a renderer
  error, check `docker compose logs render-worker` and
  `docker compose logs renderer`.
- Video generation needs a real LLM provider for useful plans; the default
  `fake` provider produces a deterministic demo plan for development.
- All services use `restart: unless-stopped`. A crashed worker is restarted by
  Docker and leases allow abandoned jobs to be reclaimed.
- Login, registration, and demo start are rate limited per client in the single
  API process. Caddy overwrites `X-Forwarded-For` with the real client address,
  so clients cannot spoof the rate-limit key. For multiple API processes, put a
  shared rate limiter at the proxy; do not scale the API process for this SQLite
  deployment.

## Cross-site alternative

Only if the web app and API must live on unrelated sites, set:

```dotenv
NEXT_PUBLIC_API_URL=https://api.example.net
ACEFLOW_CORS_ORIGINS=https://app.example.com
ACEFLOW_SESSION_COOKIE_SAMESITE=none
ACEFLOW_SESSION_COOKIE_SECURE=true
```

This requires HTTPS on both origins, third-party cookie support in browsers,
and explicit CORS headers. Same-origin proxying above is more reliable and is
the recommended configuration.
