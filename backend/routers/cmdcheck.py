# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — Paste-command checker (ClickFix)
#   from routers.cmdcheck import router as cmdcheck_router
#   app.include_router(cmdcheck_router)
#
# POST /cmd/check  {"command": "...", "context": "told_by_page"}
#   Explains what a command would do, as text only: it is never run and nothing
#   it names is fetched. See core/cmdcheck.py.
# ─────────────────────────────────────────────────────────────────────────────
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from core import cmdcheck

router = APIRouter(prefix="/cmd", tags=["Command check"])


class CommandIn(BaseModel):
    command: str = Field(..., min_length=1, max_length=cmdcheck.MAX_INPUT,
                         description="The command a page, pop-up or message asked you to run")
    context: Literal["unknown", "told_by_page", "installing"] = "unknown"


@router.post("/check")
def check_command(body: CommandIn):
    return cmdcheck.check(body.command, body.context)
