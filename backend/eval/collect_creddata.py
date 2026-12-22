"""Collect a pinned sample of Samsung/CredData (Apache-2.0) for the secret scanner evaluation.

CredData labels lines in public repositories as real credentials or not, but
ships only line numbers and commits. This fetches up to MAX_FILES labelled
files per repository (chosen by hash, so labels cannot influence the sample).

Files can contain other people's credentials that were already public. They go
only to the git-ignored cache, are never printed, and must never be tested
against a live service. Needs the `gh` CLI.

    python -m eval.collect_creddata
"""
import binascii
import concurrent.futures as cf
import csv
import hashlib
import io
import json
import pathlib
import re
import subprocess
import tarfile
import urllib.parse

import httpx

COMMIT = "69d7ecafcba0274762d92aaf23f25c652292c31d"
CACHE = pathlib.Path(__file__).resolve().parent / ".cache" / "creddata"
MAX_FILES = 20
MAX_BYTES = 1024 * 1024
FIELDS = ("LineStart", "LineEnd", "GroundTruth", "ValueStart", "ValueEnd", "Category")


def metadata() -> tuple[dict, dict]:
    url = f"https://codeload.github.com/Samsung/CredData/tar.gz/{COMMIT}"
    raw = httpx.get(url, timeout=300, follow_redirects=True).content
    snapshot, meta = {}, {}
    with tarfile.open(fileobj=io.BytesIO(raw)) as tar:  # read in memory, nothing is extracted
        for m in tar:
            name = m.name.split("/", 1)[-1]
            if name == "snapshot.json":
                snapshot = json.load(tar.extractfile(m))
            elif name.startswith("meta/") and name.endswith(".csv"):
                text = tar.extractfile(m).read().decode("utf-8")
                meta[name[5:-4]] = list(csv.DictReader(io.StringIO(text)))
    return snapshot, meta


def collect(client: httpx.Client, repo_id: str, url: str, rows: list[dict]) -> list[dict]:
    short = f"{binascii.crc32(binascii.unhexlify(repo_id)):08x}"
    commit, repo = repo_id[:40], url.removeprefix("https://github.com/")
    wanted = sorted({r["FileID"] for r in rows}, key=lambda i: hashlib.sha256((short + i).encode()).digest())[:MAX_FILES]
    r = subprocess.run(["gh", "api", f"repos/{repo}/git/trees/{commit}?recursive=1"], capture_output=True, text=True,
                       encoding="utf-8")
    if r.returncode:
        return []
    paths = {hashlib.sha256(t["path"].encode()).hexdigest()[:8]: t for t in json.loads(r.stdout)["tree"]
             if t["type"] == "blob"}
    out = []
    for fid in wanted:
        t = paths.get(fid)
        if not t or t["size"] > MAX_BYTES:
            continue
        res = client.get(f"https://raw.githubusercontent.com/{repo}/{commit}/{urllib.parse.quote(t['path'])}")
        if res.status_code != 200:
            continue
        # Stored under the hash, never the original name: names are other people's text.
        name = pathlib.PurePosixPath(t["path"]).name
        ext = re.sub(r"[^a-z0-9.]", "", pathlib.PurePosixPath(name).suffix.lower())[:12]
        file = f"{short}_{fid}{ext if len(ext) > 1 else ''}"
        (CACHE / "files" / file).write_bytes(res.content)
        out.append({"repo": short, "file": file, "name": name,
                    "labels": [{k: r[k] for k in FIELDS} for r in rows if r["FileID"] == fid]})
    return out


def main():
    snapshot, meta = metadata()
    (CACHE / "files").mkdir(parents=True, exist_ok=True)
    jobs = [(i, u, meta.get(f"{binascii.crc32(binascii.unhexlify(i)):08x}", [])) for i, u in snapshot.items()]
    limits = httpx.Limits(max_keepalive_connections=16, max_connections=16)
    with httpx.Client(timeout=60, limits=limits) as client, cf.ThreadPoolExecutor(16) as pool:
        results = list(pool.map(lambda j: collect(client, *j), jobs))
    index = sorted((e for r in results for e in r), key=lambda e: e["file"])
    (CACHE / "index.json").write_text(json.dumps(index), encoding="utf-8")
    print(f"{len(jobs)} repositories listed, {sum(bool(r) for r in results)} available, {len(index)} files")


if __name__ == "__main__":
    main()
