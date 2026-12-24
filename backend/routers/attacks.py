"""Live attacks on decoy servers. See engines/live_attacks.py for the source and its limits."""
from fastapi import APIRouter, HTTPException, Query

from engines import live_attacks

router = APIRouter(prefix="/attacks", tags=["Live attacks"])


@router.get("/live")
async def attacks_live(since: float = Query(0.0, ge=0, allow_inf_nan=False)):
    """Attacks learned of after `since`, the `now` of the last answer. Without it, the last minute or so."""
    try:
        return await live_attacks.live.recent(since)
    except live_attacks.SourceError as e:
        raise HTTPException(502, str(e)) from None


@router.get("/day")
async def attacks_day():
    """Counts of the last 24 hours, read at most every five minutes."""
    try:
        return await live_attacks.live.day()
    except live_attacks.SourceError as e:
        raise HTTPException(502, str(e)) from None
