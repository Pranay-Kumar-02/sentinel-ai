"""
CVSS v3.0/v3.1 base score from a vector string (FIRST CVSS v3.1
specification, section 7). OSV advisories carry vectors, not scores.
CVSS v4.0 scoring uses lookup tables and is not computed here: v4 vectors
return score None and only the attack vector / privileges are read.
"""
from __future__ import annotations

import math

_W = {
    "AV": {"N": 0.85, "A": 0.62, "L": 0.55, "P": 0.2},
    "AC": {"L": 0.77, "H": 0.44},
    "UI": {"N": 0.85, "R": 0.62},
    "CIA": {"H": 0.56, "L": 0.22, "N": 0.0},
}
_PR = {"U": {"N": 0.85, "L": 0.62, "H": 0.27}, "C": {"N": 0.85, "L": 0.68, "H": 0.5}}
_AV_NAME = {"N": "NETWORK", "A": "ADJACENT_NETWORK", "L": "LOCAL", "P": "PHYSICAL"}
_PR_NAME = {"N": "NONE", "L": "LOW", "H": "HIGH"}


def _roundup(x: float) -> float:
    """Spec Appendix A: round up to one decimal, avoiding float artefacts."""
    i = round(x * 100_000)
    return i / 100_000.0 if i % 10_000 == 0 else (math.floor(i / 10_000) + 1) / 10.0


def _metrics(vector: str) -> dict:
    parts = vector.strip().split("/")
    return dict(p.split(":", 1) for p in parts[1:] if ":" in p)


def severity_label(score: float | None) -> str | None:
    if score is None:
        return None
    if score == 0:
        return "NONE"
    return "LOW" if score < 4 else "MEDIUM" if score < 7 else "HIGH" if score < 9 else "CRITICAL"


def parse_vector(vector: str) -> dict | None:
    """{score, version, severity, attack_vector, privileges, vector} or None if unparseable."""
    if not vector or not vector.startswith("CVSS:"):
        return None
    version = vector.split("/", 1)[0].split(":", 1)[1]
    m = _metrics(vector)
    base = {"version": version, "vector": vector,
            "attack_vector": _AV_NAME.get(m.get("AV", "")), "privileges": _PR_NAME.get(m.get("PR", ""))}
    if not version.startswith("3"):
        return {**base, "score": None, "severity": None}
    try:
        scope = m["S"]
        iss = 1 - (1 - _W["CIA"][m["C"]]) * (1 - _W["CIA"][m["I"]]) * (1 - _W["CIA"][m["A"]])
        impact = 6.42 * iss if scope == "U" else 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15
        expl = 8.22 * _W["AV"][m["AV"]] * _W["AC"][m["AC"]] * _PR[scope][m["PR"]] * _W["UI"][m["UI"]]
    except KeyError:
        return {**base, "score": None, "severity": None}
    if impact <= 0:
        score = 0.0
    elif scope == "U":
        score = _roundup(min(impact + expl, 10))
    else:
        score = _roundup(min(1.08 * (impact + expl), 10))
    return {**base, "score": score, "severity": severity_label(score)}
