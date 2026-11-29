API_PORT ?= 8000
WEB_PORT ?= 3000

.PHONY: setup test test-backend test-frontend test-e2e lint build dev api web worker migrate eval clean

setup:
	cd backend && uv sync --python 3.12
	cd frontend && npm install
	npm install
	test -f .env || cp .env.example .env
	cd backend && uv run alembic upgrade head
	npx playwright install chromium

test: test-backend test-frontend test-e2e

test-backend:
	cd backend && uv run ruff check .
	cd backend && uv run ruff format --check .
	cd backend && uv run pytest

test-frontend:
	cd frontend && npm run lint
	cd frontend && npm run typecheck
	cd frontend && npm run test

test-e2e:
	npm run test:e2e

lint:
	cd backend && uv run ruff check .
	cd backend && uv run ruff format --check .
	cd frontend && npm run lint

build:
	cd backend && uv run python -c "import app.main"
	cd frontend && npm run build

api: migrate
	cd backend && ACEFLOW_CORS_ORIGINS=http://localhost:$(WEB_PORT) uv run uvicorn app.main:app --reload --port $(API_PORT)

web:
	cd frontend && NEXT_PUBLIC_API_URL=http://localhost:$(API_PORT) npm run dev -- -p $(WEB_PORT)

worker:
	cd backend && uv run python -m app.worker

migrate:
	cd backend && uv run alembic upgrade head

dev: migrate
	@set -m; \
	(cd backend && ACEFLOW_CORS_ORIGINS=http://localhost:$(WEB_PORT) uv run uvicorn app.main:app --reload --port $(API_PORT)) & API=$$!; \
	(cd backend && uv run python -m app.worker) & WORKER=$$!; \
	(cd frontend && NEXT_PUBLIC_API_URL=http://localhost:$(API_PORT) npm run dev -- -p $(WEB_PORT)) & WEB=$$!; \
	trap 'kill -TERM -- -$$API -$$WORKER -$$WEB 2>/dev/null' INT TERM EXIT; \
	wait

eval:
	@echo "eval/ is not implemented until Phase 7. No results are claimed."
	@exit 1

clean:
	rm -rf backend/var frontend/.next frontend/coverage test-results playwright-report
	find . -name "__pycache__" -type d -prune -exec rm -rf {} +
