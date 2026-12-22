"""MITRE ATT&CK technique IDs, checked against one pinned official release.

A language model can name a technique that never existed or was retired. Only
IDs found in core/data/attack_techniques.json are reported as techniques.
Rebuild that file with eval/build_attack_ids.py.
"""
import json
import pathlib
import re

_DATA = json.loads((pathlib.Path(__file__).parent / "data" / "attack_techniques.json").read_text(encoding="utf-8"))
VERSION = _DATA["version"]
TECHNIQUES = _DATA["techniques"]

_ID = re.compile(r"\bT\d{4}(?:\.\d{3})?\b", re.IGNORECASE)
MAX_TECHNIQUES = 5


def resolve(technique_id: str) -> dict | None:
    """{id, name, tactics, url} for a current technique; follows official replacements of retired IDs."""
    tid = technique_id.upper()
    seen = set()
    while (entry := TECHNIQUES.get(tid)) and entry.get("retired") and tid not in seen:
        seen.add(tid)
        tid = entry["replaced_by"] or ""
    if not entry or entry.get("retired"):
        return None
    out = {"id": tid, "name": entry["name"], "tactics": entry["tactics"],
           "url": f"https://attack.mitre.org/techniques/{tid.replace('.', '/')}/"}
    if tid != technique_id.upper():
        out["replaces"] = technique_id.upper()
    return out


def validate(text: str) -> tuple[list[dict], list[str]]:
    """Techniques named in free text, and the IDs left out because the release does not have them."""
    found, rejected = {}, []
    for tid in dict.fromkeys(m.upper() for m in _ID.findall(text or "")):
        technique = resolve(tid)
        if technique:
            found.setdefault(technique["id"], technique)
        else:
            rejected.append(tid)
    return list(found.values())[:MAX_TECHNIQUES], rejected[:MAX_TECHNIQUES]
