"""Small request-policy middleware for public deployments.

Cookie-authenticated mutations are protected by SameSite cookies and an exact
Origin check. Login, registration, and demo start are also rate limited with a
per-process fixed window; the API is deployed as a single process.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque
from collections.abc import Awaitable, Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp

from .config import Settings

MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
RATE_LIMITED_PATHS = frozenset({"/api/auth/login", "/api/auth/register", "/api/demo/start"})
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_REQUESTS = 30


class RequestPolicyMiddleware(BaseHTTPMiddleware):
    def __init__(self, app: ASGIApp, *, settings: Settings) -> None:
        super().__init__(app)
        self.settings = settings
        self.allowed_origins = set(settings.cors_origin_list)
        self._requests: dict[str, deque[float]] = defaultdict(deque)

    def _client_key(self, request: Request) -> str:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",", 1)[0].strip()
        return request.client.host if request.client else "unknown"

    def _rate_limited(self, request: Request) -> bool:
        now = time.monotonic()
        window = self._requests[self._client_key(request)]
        while window and now - window[0] >= RATE_LIMIT_WINDOW_SECONDS:
            window.popleft()
        if len(window) >= RATE_LIMIT_MAX_REQUESTS:
            return True
        window.append(now)
        return False

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if request.method in MUTATING_METHODS:
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") not in self.allowed_origins:
                return JSONResponse(status_code=403, content={"detail": "Origin not allowed"})
            if request.url.path in RATE_LIMITED_PATHS and self._rate_limited(request):
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests; try again shortly"},
                    headers={"Retry-After": str(RATE_LIMIT_WINDOW_SECONDS)},
                )
        return await call_next(request)
