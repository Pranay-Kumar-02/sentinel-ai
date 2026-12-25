"""
Recognises a plain notice: a bank or wallet alert, or a one-time code, that asks
for nothing.

AI models tend to call every text about money suspicious. This says, in the
trusted part of the question, that the text has no link, no request and no
private number to call. It never decides a verdict: anyone can write such a
text, and a fake "money received" alert is used to ask for it back afterwards.
"""
from __future__ import annotations

import re

from core.domain import hostname_from, is_official

_AMOUNT = r"(?:\brs[.\s]{0,3}|inr|₹|usd|gbp|eur|aed|[$£€])\s*\d"
_MOVED = (r"\b(?:debited|credited|credit|debit|dr|cr|spent|sent|received|paid|withdrawn|deposited|transferred|transfer|"
          r"deducted|used|txn|transaction|purchase|balance|bal)\b")
_ACCOUNT = r"\b(?:a/?c|acct?|account|card|creditcard|wallet|upi|imps|neft|rrn|bal(?:ance)?)\b"
_CODE = re.compile(r"\b\d{4,8}\b[^.\n]{0,40}\b(?:otp|code|password)\b|\b(?:otp|code|password)\b[^.\n]{0,60}\b\d{4,8}\b", re.I)
_KEEP_SECRET = re.compile(r"\b(?:do not|don['’]?t|never)\s+(?:\w+\s+){0,2}(?:share|disclose|tell|give)\b", re.I)

# Whatever asks the reader to do something. "SMS BLOCK ... to" and "not you?" are part of real alerts.
_ASKS = re.compile(
    r"\b(?:click|tap|install|download|apk|update|verify|verification|kyc|confirm|submit|enter|accept|approve|claim|redeem|"
    r"can be credited|check now|type|cancel|kar(?:ein|o|en|iye)|win|won|winner|prize|lottery|reward|loan|offer|invest|job|refund|return(?:ed)?|send (?:it|back|me)|give back|by mistake|"
    r"wrongly|accidentally|whats?app|telegram|suspend\w*|blocked|deactivat\w*|disconnect\w*|expir\w*|urgent\w*|immediately|"
    r"pending|failed|penalty|fine|legal|police|fee|charges? of|pay (?:now|rs|inr|the)|congrat\w*|dear (?:user|winner))\b", re.I)
_TOLL_FREE = re.compile(r"^(?:0|91)?(?:1800|1860|180)")
_CALL = re.compile(r"\b(?:call|contact|dial|ring|phone|helpline|customer care)\b[^\d\n]{0,25}(\+?\d[\d\s-]{6,16}\d)", re.I)

_PRIVATE_CALL = re.compile(r"\b[6-9]\d{9}\b[^.\n]{0,12}\bcall\b", re.I)


def plain_notice(text: str, urls: list[str]) -> str | None:
    """What kind of plain notice this is, or None."""
    if len(text) > 600 or any(not is_official(hostname_from(u) or "") for u in urls):
        return None
    body = _KEEP_SECRET.sub(" ", text)
    if _ASKS.search(body) or re.search(r"\bshare\b", body, re.I):
        return None
    if _PRIVATE_CALL.search(text) or any(not _TOLL_FREE.match(re.sub(r"\D", "", n)) for n in _CALL.findall(text)):
        return None
    if _CODE.search(text) and _KEEP_SECRET.search(text):
        return "a one-time code with the advice not to share it"
    if re.search(_AMOUNT, text, re.I) and re.search(_MOVED, text, re.I) and re.search(_ACCOUNT, text, re.I):
        came_in = re.search(r"\b(?:credited|received|deposited|cashback)\b", text, re.I)
        return "a notice that money came in" if came_in else "a notice about a payment"
    return None
