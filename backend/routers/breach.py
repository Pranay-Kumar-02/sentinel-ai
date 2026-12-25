# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — Breach Monitor Router
#
# Flow:
#   1. XposedOrNot: which breaches the address appears in (free, no key)
#   2. Details from the full breach lists that Have I Been Pwned (CC BY 4.0)
#      and XposedOrNot publish, kept in memory for a day
# ─────────────────────────────────────────────────────────────────────────────

import asyncio
import time

import httpx

from core.netguard import path_segment
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from core.errors import public_error

router = APIRouter(prefix="/breach", tags=["Breach Monitor"])

XON_BASE  = "https://api.xposedornot.com/v1"
HIBP_BASE = "https://haveibeenpwned.com/api/v3"
HEADERS   = {"User-Agent": "Sentinel-AI-CTI-Platform"}


# Both services publish their full breach list. One download a day answers every
# look-up; asking for each breach on its own hit the rate limit, and an address
# in 217 breaches lost the details of 157 of them.
LIST_TTL = 24 * 3600
_lists: dict = {"at": 0.0, "by_name": {}}
_lists_lock = asyncio.Lock()


def _from_xon(b: dict) -> dict:
    return {
        "Name": b.get("breachID", ""), "Title": b.get("breachID", ""), "Domain": b.get("domain") or "",
        "BreachDate": (b.get("breachedDate") or "Unknown")[:10], "AddedDate": b.get("addedDate") or "",
        "ModifiedDate": "", "PwnCount": b.get("exposedRecords") or 0, "Description": b.get("exposureDescription") or "",
        "LogoPath": b.get("logo") or "", "DataClasses": b.get("exposedData") or [],
        "IsVerified": bool(b.get("verified")), "IsFabricated": False, "IsSensitive": bool(b.get("sensitive")),
        "IsRetired": False, "IsSpamList": False,
    }


async def breach_details(client: httpx.AsyncClient) -> dict[str, dict]:
    """Every known breach by lower-case name: Have I Been Pwned's record, else XposedOrNot's."""
    async with _lists_lock:
        if _lists["by_name"] and time.monotonic() - _lists["at"] < LIST_TTL:
            return _lists["by_name"]

        async def load(url: str):
            try:
                r = await client.get(url, headers=HEADERS)
                return r.json() if r.status_code == 200 else None
            except (httpx.HTTPError, ValueError) as exc:
                public_error(exc, "breach list")
                return None
        hibp, xon = await asyncio.gather(load(f"{HIBP_BASE}/breaches"), load(f"{XON_BASE}/breaches"))
        by_name = {b["Name"].lower(): b for b in map(_from_xon, (xon or {}).get("exposedBreaches") or []) if b["Name"]}
        by_name.update({b["Name"].lower(): b for b in hibp or [] if b.get("Name")})
        if hibp and xon:
            _lists.update(at=time.monotonic(), by_name=by_name)
        return by_name or _lists["by_name"]


class BreachIn(BaseModel):
    email: str = Field(max_length=320, description="Email address to check")


@router.post("/check")
async def check_breach_private(body: BreachIn):
    """The address travels in the body, so it never lands in a request log."""
    return await check_breach(body.email)


@router.get("/check", deprecated=True)
async def check_breach(email: str = Query(..., description="Email address to check")):
    """
    Check if an email appears in any known data breaches. For older copies of
    the site only: here the address is part of the web address and gets logged.
    
    Step 1: XposedOrNot detects breach names (free, no key)
    Step 2: details come from the published breach lists
    """
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Invalid email address")

    email = email.strip().lower()

    async with httpx.AsyncClient(timeout=20.0) as client:
        # ── Step 1: Get breach names from XposedOrNot ─────────────────────────
        try:
            xon_res = await client.get(
                f"{XON_BASE}/check-email/{path_segment(email)}",
                headers=HEADERS,
            )
        except httpx.ConnectError:
            raise HTTPException(status_code=503, detail="Could not connect to breach detection service.")
        except httpx.TimeoutException:
            raise HTTPException(status_code=504, detail="Breach detection timed out.")

        # No breaches found
        if xon_res.status_code == 404:
            return JSONResponse(content={
                "breaches": [],
                "clean":    True,
                "count":    0,
                "email":    email,
            })

        if xon_res.status_code == 429:
            raise HTTPException(status_code=429, detail="Rate limited. Please wait 30 seconds and try again.")

        if xon_res.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail=f"Breach detection service returned {xon_res.status_code}."
            )

        xon_data     = xon_res.json()
        raw_breaches = xon_data.get("breaches", []) or []
        breach_names = []
        for item in raw_breaches:
            if isinstance(item, list):
                breach_names.extend(str(b) for b in item if b)
            elif item:
                breach_names.append(str(item))

        if not breach_names:
            return JSONResponse(content={
                "breaches": [],
                "clean":    True,
                "count":    0,
                "email":    email,
            })

        # ── Step 2: Details of each breach, from the published lists ──────────
        details = await breach_details(client)
        fields = ("Name", "Title", "Domain", "BreachDate", "AddedDate", "ModifiedDate", "PwnCount", "Description",
                  "LogoPath", "DataClasses", "IsVerified", "IsFabricated", "IsSensitive", "IsRetired", "IsSpamList")
        breaches = []
        for name in dict.fromkeys(breach_names):
            detail = details.get(name.lower())
            if detail:
                breaches.append({k: detail.get(k) for k in fields})
            else:
                breaches.append({
                    "Name": name, "Title": name, "Domain": "", "BreachDate": "Unknown", "PwnCount": 0,
                    "Description": f"This address is listed in the {name} breach. No details are published.",
                    "DataClasses": ["Email addresses"], "IsVerified": False, "IsSensitive": False,
                })

        # Sort by PwnCount descending (biggest breaches first)
        breaches.sort(key=lambda b: b.get("PwnCount") or 0, reverse=True)

        return JSONResponse(content={
            "breaches": breaches,
            "clean":    False,
            "count":    len(breaches),
            "email":    email,
        })


@router.get("/breach/{name}")
async def get_breach_detail(name: str):
    """
    Get full details of a specific breach by name.
    Uses HIBP public endpoint — free, no key required.
    """
    async with httpx.AsyncClient(timeout=20.0) as client:
        details = await breach_details(client)
    if not details:
        raise HTTPException(status_code=503, detail="The breach lists could not be loaded. Try again in a minute.")
    found = details.get(name.strip().lower())
    if not found:
        raise HTTPException(status_code=404, detail="That breach is not in the published lists.")
    return found
