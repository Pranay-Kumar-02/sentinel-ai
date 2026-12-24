"""Save the settings files of public repositories for eval.repocheck_eval.

    python -m eval.repocheck_collect <list name> [owner/name ...]     (names also on standard input)

Reads through the GitHub CLI (`gh`). Only the files Repo Check looks at are saved,
as text inside JSON in the ignored cache. Scripts that those files start are listed
with their size and never downloaded.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import httpx

from core.repocheck import is_lockfile, wanted

CACHE = Path(__file__).parent / ".cache" / "repocheck"
HTTP = httpx.Client(timeout=20, follow_redirects=True)


def tree_of(repo: str) -> dict | None:
    try:
        done = subprocess.run(["gh", "api", f"repos/{repo}/git/trees/HEAD?recursive=1"], capture_output=True, timeout=40)
    except subprocess.TimeoutExpired:
        return None
    return json.loads(done.stdout.decode("utf-8", "replace")) if done.returncode == 0 else None


def collect(repo: str) -> str:
    out = CACHE / f"{repo.replace('/', '__')}.json"
    if out.exists():
        return "kept"
    doc = tree_of(repo)
    if not doc:
        return "unreadable"
    blobs = [t for t in doc["tree"] if t["type"] == "blob"]
    # Lock files are large and only matter for the package lookup, which has its own tests.
    picks = [t for t in blobs if wanted(t["path"]) and not is_lockfile(t["path"]) and t["size"] <= 512 * 1024][:120]
    files = []
    for t in picks:
        try:
            r = HTTP.get(f"https://raw.githubusercontent.com/{repo}/HEAD/{quote(t['path'])}")
        except httpx.HTTPError:
            continue
        if r.status_code == 200:
            files.append({"path": t["path"], "size": t["size"], "content": r.text})
    out.write_text(json.dumps({"repo": repo, "tree": doc["sha"], "partial": doc.get("truncated", False), "files": files,
                               "paths": [[t["path"], t["size"]] for t in blobs]}), encoding="utf-8")
    return f"{len(files)} files"


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    name, repos = sys.argv[1], sys.argv[2:] or sys.stdin.read().split()
    repos = list(dict.fromkeys(repos))
    with ThreadPoolExecutor(12) as pool:
        for repo, status in zip(repos, pool.map(collect, repos)):
            print(f"{status:12} {repo}")
    (CACHE / f"{name}.list").write_text("\n".join(repos), encoding="utf-8")
