"""
Takes promises of safety out of the AI model's answer.

The model reads words only. It never sees the file, runs no virus scan and opens
no link, so it cannot know that something "can be safely opened". It is told so
in its instructions; this is the check for when it says it anyway.
"""
from __future__ import annotations

import re

_USE = r"(?:open|click|download|us|view|visit|install|run|enabl|trust|proceed|access|shar|scan|pay)\w*"
_ALWAYS = re.compile(
    rf"\b(?:can|may|could|is|are|be)\b[^.;]{{0,30}}\bsafely\s+(?:be\s+)?{_USE}"
    rf"|\b(?:can|may)\b[^.;]{{0,30}}\b{_USE}\s+(?:\w+\s+){{0,3}}safely\b"
    rf"|^\W*(?:\d+[.)]\s*)?safely\s+{_USE}"
    r"|\b(?:is|are|be|it['’]s|seems|appears|looks)\s+(?:(?!not\b|un)\w+\s+){0,2}(?:safe|harmless|clean|(?:virus|malware|risk)-free)\b"
    r"|\b(?:completely|totally|perfectly|entirely|absolutely|100%)\s+(?:safe|harmless|secure)\b"
    r"|\bno\s+(?:\w+\s+){0,3}(?:scan\w*|anti-?virus|precautions?|warnings?|verification)\b[^.;]{0,60}\b(?:required|needed|necessary)\b"
    r"|\bpos(?:es?|ing)\s+(?:no|zero)\s+(?:\w+\s+){0,2}(?:risk|threat|danger)s?\b"
    r"|\bfree\s+(?:of|from)\s+(?:any\s+)?(?:malware|virus\w*|threats?)\b", re.IGNORECASE)
# For a file, "no action needed" and "no macros" are claims about parts the model never saw.
_FILE = re.compile(
    r"\bno\s+(?:\w+\s+){0,3}actions?\s+(?:is\s+|are\s+)?(?:required|needed|necessary)\b"
    r"|\b(?:no|without)\b[^.;]*\b(?:malware|virus(?:es)?|macros?|javascript|scripts?|executable|malicious\s+(?:content|code|software|indicators?|payloads?))\b", re.IGNORECASE)
# "Do not assume it is safe", "until you know it is safe", "the sender says it is safe" are not promises.
_GUARD = re.compile(
    r"(?:\b(?:not|never|cannot|avoid|unless|until|whether|if|before|only|verify|confirm|sure|ensure|assume|says?|claims?|pretends?|promises)\b|n['’]t\b)[^,;.]{0,60}$",
    re.IGNORECASE)
_ECHO = re.compile(r"\n\s*UNTRUSTED CONTENT RULES:.*", re.IGNORECASE | re.DOTALL)  # models repeat their own instructions
FIELDS = ("explanation", "technical_analysis", "recommended_actions", "educational_note")


def _promise(sentence: str, is_file: bool) -> bool:
    for rx in (_ALWAYS, _FILE) if is_file else (_ALWAYS,):
        for m in rx.finditer(sentence):
            if not _GUARD.search(sentence[:m.start()]):
                return True
    return False


def without_promises(answer: dict, is_file: bool) -> dict:
    """The answer without sentences that promise safety; `left_out` counts them."""
    out, left_out = dict(answer), 0
    for field in FIELDS:
        text = answer.get(field)
        if not isinstance(text, str) or not text:
            continue
        lines = []
        for line in _ECHO.sub("", text).split("\n"):
            parts = re.split(r"(?<=[.!?])(?<!\d\.)\s+", line)
            kept = [s for s in parts if not _promise(s, is_file)]
            left_out += len(parts) - len(kept)
            if kept or not line:
                lines.append(" ".join(kept))
        out[field] = "\n".join(lines).strip()
    if left_out and not out.get("explanation") and out.get("verdict") == "SAFE":
        out["explanation"] = "The AI model found no warning signs in the text."
    return {**out, "left_out": left_out}
