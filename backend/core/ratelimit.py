"""
Per-client request limits and an early request-size cap.

Why: every endpoint is public, and several spend limited third-party quota
(OpenRouter, VirusTotal at 4 requests/minute on the free tier, Safe
Browsing) or fan out into hundreds of DNS lookups. Without limits one
client can exhaust them for everyone.

Configuration (environment variables):
  RATE_LIMIT_EXPENSIVE  "<requests>/<seconds>" for quota-spending endpoints (default 10/60)
  RATE_LIMIT_DEFAULT    "<requests>/<seconds>" for everything else         (default 60/60)
  TRUSTED_PROXY_HOPS    number of reverse proxies in front of the app       (default 0)
                        Set to 1 on Render, so the client IP is read from the
                        X-Forwarded-For entry that Render's proxy appended.
                        Entries further left are client-controlled and ignored.

Limits are kept in process memory: they apply per running instance and reset
on restart. That fits a single small instance; several instances would need
a shared store such as Redis.
"""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

EXPENSIVE_PREFIXES = (
    "/analyze", "/fullscan", "/osint", "/forensics", "/qr/decode",
    "/typosquat", "/breach/check", "/deps/analyze", "/ct/watch",
    "/workflow/audit", "/repo/check", "/chat",
)
EXEMPT_PATHS = {"/", "/health", "/docs", "/openapi.json", "/redoc"}
MAX_BODY_BYTES = 11 * 1024 * 1024  # 10 MB file plus multipart overhead


def _parse(spec: str, default: tuple[int, int]) -> tuple[int, int]:
    try:
        count, seconds = spec.split("/")
        return max(1, int(count)), max(1, int(seconds))
    except (ValueError, AttributeError):
        return default


class RateLimiter:
    def __init__(self) -> None:
        self.configure()

    def configure(self, expensive: str | None = None, default: str | None = None,
                  proxy_hops: int | None = None) -> None:
        self.expensive = _parse(expensive or os.getenv("RATE_LIMIT_EXPENSIVE", "10/60"), (10, 60))
        self.default = _parse(default or os.getenv("RATE_LIMIT_DEFAULT", "60/60"), (60, 60))
        hops = proxy_hops if proxy_hops is not None else os.getenv("TRUSTED_PROXY_HOPS", "0")
        try:
            self.proxy_hops = max(0, int(hops))
        except ValueError:
            self.proxy_hops = 0
        self.reset()

    def reset(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._last_sweep = time.monotonic()

    def client_id(self, request: Request) -> str:
        peer = request.client.host if request.client else "unknown"
        if self.proxy_hops:
            forwarded = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
            if len(forwarded) >= self.proxy_hops:
                return forwarded[-self.proxy_hops]
        return peer

    def check(self, key: str, limit: tuple[int, int]) -> int:
        """Record a hit. Returns 0 if allowed, otherwise seconds until the next slot."""
        count, window = limit
        now = time.monotonic()
        self._sweep(now)
        hits = self._hits[key]
        while hits and hits[0] <= now - window:
            hits.popleft()
        if len(hits) >= count:
            return max(1, int(hits[0] + window - now) + 1)
        hits.append(now)
        return 0

    def _sweep(self, now: float) -> None:
        """Drop idle clients now and then, so memory stays bounded."""
        if now - self._last_sweep < 60:
            return
        self._last_sweep = now
        longest = max(self.expensive[1], self.default[1])
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= now - longest]:
            del self._hits[key]


limiter = RateLimiter()


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "Request too large. Max 10MB."}, status_code=413)

        path = request.url.path
        if request.method == "OPTIONS" or path in EXEMPT_PATHS:
            return await call_next(request)

        expensive = path.startswith(EXPENSIVE_PREFIXES)
        bucket = "expensive" if expensive else "default"
        retry_after = limiter.check(f"{bucket}:{limiter.client_id(request)}",
                                    limiter.expensive if expensive else limiter.default)
        if retry_after:
            return JSONResponse(
                {"detail": f"Too many requests. Try again in {retry_after} seconds."},
                status_code=429,
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)
