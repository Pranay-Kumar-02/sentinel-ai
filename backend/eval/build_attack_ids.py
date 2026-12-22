"""Build core/data/attack_techniques.json from MITRE's official STIX bundle.

    python -m eval.build_attack_ids        (from backend/)

Pinned to one release. To update, change VERSION, COMMIT and rerun. Keeps only
technique IDs, names, tactics and what replaced a retired ID.
"""
import json
import pathlib

import httpx

VERSION = "20.1"
COMMIT = "a8db2f52eb933c9c99060c123e088b3326d3a607"
URL = f"https://raw.githubusercontent.com/mitre-attack/attack-stix-data/{COMMIT}/enterprise-attack/enterprise-attack-{VERSION}.json"
HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "core" / "data" / "attack_techniques.json"
NOTICE = ("© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of "
          "The MITRE Corporation. Licence: https://attack.mitre.org/resources/legal-and-branding/terms-of-use/")


def attack_id(obj):
    return next((r["external_id"] for r in obj.get("external_references", []) if r.get("source_name") == "mitre-attack"), None)


def build(bundle):
    objs = bundle["objects"]
    patterns = {o["id"]: o for o in objs if o["type"] == "attack-pattern"}
    replaced = {r["source_ref"]: r["target_ref"] for r in objs if r["type"] == "relationship" and r["relationship_type"] == "revoked-by"}
    tactics = {o["x_mitre_shortname"]: o["name"] for o in objs if o["type"] == "x-mitre-tactic"}
    out = {}
    # Active entries last, so they win if a retired object shares an ID.
    for o in sorted(patterns.values(), key=lambda o: not (o.get("revoked") or o.get("x_mitre_deprecated"))):
        tid = attack_id(o)
        if o.get("revoked"):
            target = patterns.get(replaced.get(o["id"]))
            out[tid] = {"name": o["name"], "retired": True, "replaced_by": attack_id(target) if target else None}
        elif o.get("x_mitre_deprecated"):
            out[tid] = {"name": o["name"], "retired": True, "replaced_by": None}
        else:
            out[tid] = {"name": o["name"], "tactics": [tactics[p["phase_name"]] for p in o["kill_chain_phases"]]}
    return dict(sorted(out.items()))


def main():
    cache = HERE / ".cache" / f"enterprise-attack-{VERSION}.json"
    if not cache.exists():
        cache.parent.mkdir(exist_ok=True)
        cache.write_bytes(httpx.get(URL, timeout=120, follow_redirects=True).raise_for_status().content)
    techniques = build(json.loads(cache.read_text(encoding="utf-8")))
    rows = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in techniques.items())
    OUT.write_text(f'{{"version": "{VERSION}", "notice": {json.dumps(NOTICE, ensure_ascii=False)}, "techniques": {{\n{rows}\n}}}}\n',
                   encoding="utf-8", newline="\n")
    retired = sum(1 for t in techniques.values() if t.get("retired"))
    print(f"ATT&CK {VERSION}: {len(techniques) - retired} active, {retired} retired -> {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
