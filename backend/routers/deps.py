# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — Dependency risk
#   from routers.deps import router as deps_router
#   app.include_router(deps_router)
#
# POST /deps/analyze  {content, filename?}
#   SBOM (CycloneDX/SPDX JSON), requirements.txt, package-lock.json, or a
#   Trivy/Grype JSON report → known vulnerabilities ranked by exploitation
#   evidence, with the upgrade that fixes them. See core/deps.py.
# ─────────────────────────────────────────────────────────────────────────────

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from core import deps

router = APIRouter(prefix="/deps", tags=["Dependency risk"])

MAX_CONTENT = 5 * 1024 * 1024


class DepsRequest(BaseModel):
    content: str
    filename: str = ""


@router.post("/analyze")
async def analyze_dependencies(req: DepsRequest):
    if len(req.content.encode("utf-8", "ignore")) > MAX_CONTENT:
        raise HTTPException(status_code=413, detail="File too large (max 5 MB).")
    try:
        return await deps.analyze(req.content, req.filename[:200])
    except deps.DepsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="OSV.dev timed out. Try again, or upload a smaller file.") from None
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="Could not reach OSV.dev to look up vulnerabilities.") from None
