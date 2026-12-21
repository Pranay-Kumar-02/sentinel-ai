"""
Error messages that are safe to show to clients.

Raw exception text can contain internal hostnames, file paths, library
details or request URLs, so it is logged on the server and clients get a
short category plus an id to find the log line.
"""
from __future__ import annotations

import logging
import uuid

import httpx

log = logging.getLogger("sentinel")


def public_error(exc: BaseException, context: str = "") -> str:
    """Log `exc` with a traceback and return a client-safe description."""
    error_id = uuid.uuid4().hex[:8]
    log.error("[%s] %s: %r", error_id, context or "error", exc, exc_info=exc)
    if isinstance(exc, httpx.TimeoutException):
        reason = "Upstream service timed out"
    elif isinstance(exc, httpx.RequestError):
        reason = "Could not reach upstream service"
    else:
        reason = "Internal error"
    return f"{reason} (error id {error_id})"
