"""Collect a pinned sample of public GitHub Actions workflows for evaluate_wfaudit.

Repositories come from fixed search queries (language x star band). The sample
manifest (repo, commit) is saved so the run can be repeated; workflow files go
to the git-ignored cache. Needs the `gh` CLI for API access.

    python -m eval.collect_workflows
"""
import concurrent.futures as cf
import json
import pathlib
import subprocess
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent
CACHE = ROOT / ".cache" / "workflows"
MANIFEST = ROOT.parent.parent / "docs" / "eval" / "wfaudit-sample.json"
LANGS = ("python", "javascript", "typescript", "go", "rust", "java", "php", "c++")
BANDS = ("1000..1500", "3000..5000", "12000..40000")
PER_QUERY = 15
MAX_FILES = 25  # per repository, so one large project cannot dominate


def gh(path: str):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True, encoding="utf-8")
    return json.loads(r.stdout) if r.returncode == 0 else None


def pick_repos() -> list[dict]:
    out = {}
    for lang in LANGS:
        for band in BANDS:
            q = urllib.parse.quote(f"language:{lang} stars:{band} pushed:>2026-06-01 archived:false")
            res = gh(f"search/repositories?q={q}&sort=updated&per_page={PER_QUERY}") or {"items": []}
            for it in res["items"]:
                if not it["private"]:
                    out[it["full_name"]] = it["default_branch"]
    repos = []
    with cf.ThreadPoolExecutor(8) as pool:
        for name, c in zip(out, pool.map(lambda kv: gh(f"repos/{kv[0]}/commits/{kv[1]}"), out.items())):
            if c:
                repos.append({"repo": name, "commit": c["sha"]})
    return sorted(repos, key=lambda r: r["repo"])


def fetch(entry: dict) -> int:
    listing = gh(f"repos/{entry['repo']}/contents/.github/workflows?ref={entry['commit']}")
    files = sorted(f["name"] for f in listing or [] if f["type"] == "file" and f["name"].endswith((".yml", ".yaml")))
    dest = CACHE / entry["repo"].replace("/", "__") / ".github" / "workflows"
    for name in files[:MAX_FILES]:
        url = (f"https://raw.githubusercontent.com/{entry['repo']}/{entry['commit']}/.github/workflows/"
               + urllib.parse.quote(name))
        try:
            data = urllib.request.urlopen(url, timeout=60).read()
        except OSError:
            continue
        dest.mkdir(parents=True, exist_ok=True)
        # File names come from other people's repositories: keep only the last path part.
        (dest / pathlib.PurePosixPath(name).name).write_bytes(data)
    return len(files[:MAX_FILES])


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if MANIFEST.exists():
        repos = json.loads(MANIFEST.read_text(encoding="utf-8"))["repos"]
    else:
        repos = pick_repos()
    with cf.ThreadPoolExecutor(8) as pool:
        counts = list(pool.map(fetch, repos))
    kept = [r for r, n in zip(repos, counts) if n]
    MANIFEST.write_text(json.dumps({"note": "Public repositories sampled by language and stars; no findings are "
                                            "listed per repository.", "repos": kept}, indent=1), encoding="utf-8")
    print(f"{len(repos)} repositories, {len(kept)} with workflows, {sum(counts)} files")


if __name__ == "__main__":
    main()
