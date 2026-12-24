"""POST /repo/check: what a repository would run on your computer, before you open it.

The browser reads the repository (GitHub or a local folder) and sends the settings files,
the lock files and the list of paths. Nothing is run, fetched from the repository or stored.
See core/repocheck.py.
"""
from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from core import deps, repocheck

MAX_FILES = 200
MAX_LOCK_BYTES = 4 * 1024 * 1024
MAX_TOTAL_BYTES = 9 * 1024 * 1024
MAX_PATHS = 3000

router = APIRouter(prefix="/repo", tags=["Repo check"])


class RepoFile(BaseModel):
    path: str = Field(..., min_length=1, max_length=400)
    content: str = Field(..., max_length=MAX_LOCK_BYTES)


class RepoPath(BaseModel):
    path: str = Field(..., min_length=1, max_length=400)
    size: int = Field(0, ge=0)


class RepoIn(BaseModel):
    files: list[RepoFile] = Field(..., min_length=1, max_length=MAX_FILES)
    paths: list[RepoPath] = Field(default_factory=list, max_length=MAX_PATHS)


@router.post("/check")
async def check_repo(body: RepoIn):
    files = {f.path.replace("\\", "/"): f.content for f in body.files}
    if sum(len(c) for c in files.values()) > MAX_TOTAL_BYTES:
        raise HTTPException(413, "The files are larger than 9 MB in total.")
    settings, locks, too_big = {}, {}, []
    for path, content in files.items():
        if repocheck.is_lockfile(path):
            locks[path] = content
        elif repocheck.wanted(path):
            if len(content) > repocheck.MAX_FILE_BYTES:
                too_big.append({"file": path, "error": "It is larger than 512 KB."})
            else:
                settings[path] = content
    packages = await deps.malicious(locks) if locks else None
    # Parsing can take a moment for a large repository; the other requests should not wait for it.
    result = await run_in_threadpool(repocheck.report, settings | locks, {p.path: p.size for p in body.paths}, packages)
    result["errors"] += too_big
    return result
