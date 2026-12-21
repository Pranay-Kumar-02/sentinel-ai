# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — Certificate Transparency look-alike watch
#   from routers.ctwatch import router as ctwatch_router
#   app.include_router(ctwatch_router)
#
# GET /ct/watch?target=paypal.com
#   Certificates whose names contain the brand (crt.sh), grouped by site, with
#   passive ownership triage (DNS, RDAP). See core/ctwatch.py.
# ─────────────────────────────────────────────────────────────────────────────

from fastapi import APIRouter, HTTPException, Query

from core import ctwatch

router = APIRouter(prefix="/ct", tags=["Certificate Transparency"])


@router.get("/watch")
async def ct_watch(target: str = Query(..., min_length=4, max_length=253,
                                       description="Your domain (paypal.com) or brand name (paypal)")):
    try:
        return await ctwatch.watch(target)
    except ctwatch.WatchError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except ctwatch.SourceUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from None
