# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — GitHub Actions workflow auditor
#   from routers.wfaudit import router as wfaudit_router
#   app.include_router(wfaudit_router)
#
# POST /workflow/audit  {"files": [{"name": "ci.yml", "content": "..."}]}
#   Static checks on workflow YAML. Nothing is run, fetched or stored.
#   See core/wfaudit.py.
# ─────────────────────────────────────────────────────────────────────────────
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from core import wfaudit

MAX_FILES = 50
MAX_TOTAL_BYTES = 1024 * 1024

router = APIRouter(prefix="/workflow", tags=["Workflow audit"])


class WorkflowFile(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., max_length=wfaudit.MAX_BYTES)


class AuditIn(BaseModel):
    files: list[WorkflowFile] = Field(..., min_length=1, max_length=MAX_FILES)


@router.post("/audit")
def audit_workflows(body: AuditIn):
    if sum(len(f.content.encode("utf-8")) for f in body.files) > MAX_TOTAL_BYTES:
        raise HTTPException(413, "The files are larger than 1 MB in total. Check fewer at a time.")
    names = [f.name for f in body.files]
    if len(set(names)) != len(names):
        raise HTTPException(422, "Two files have the same name.")
    return wfaudit.report({f.name: f.content for f in body.files})
