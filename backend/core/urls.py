"""
Finding links in text, for every feature that reads one (messages, files, emails).

Links come back in the order they appear, once each, without the punctuation of
the sentence around them. Scam messages often leave out "http://", so a bare
address (sbi-kyc.top/login) counts too, when its ending is a real domain ending.
"""
from __future__ import annotations

import re
from html.parser import HTMLParser

from core.domain import _EXTRACT

_LINK = re.compile(
    r"https?://[^\s<>\"{}|\\^`\[\]]+"
    r"|(?<![\w@./-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:/[^\s<>\"{}|\\^`\[\]]*)?(?![\w@])",
    re.IGNORECASE,
)
# Without "http://" or a path, "today.Click here" looks like a link, so only
# lower-case names with these endings count.
_COMMON_ENDINGS = frozenset(
    "com in net org co.in org.in net.in bank.in gov.in info biz online site xyz top shop store app live club link vip "
    "cc me io co us uk co.uk ru cn icu buzz win loan click tk ml ga cf gq pw ly".split())


def _trim(url: str) -> str:
    url = url.rstrip(".,;:!?'’”*_")
    while url.endswith(")") and url.count(")") > url.count("("):
        url = url[:-1].rstrip(".,;:!?'")
    return url


def extract_urls(text: str) -> list[str]:
    found: dict[str, None] = {}
    for m in _LINK.finditer(text or ""):
        url = _trim(m.group(0))
        if not re.match(r"https?://", url, re.IGNORECASE):
            host, slash, _ = url.partition("/")
            suffix = _EXTRACT(host.split(":")[0].lower())
            if not suffix.suffix or not suffix.domain:
                continue
            if not slash and not host.lower().startswith("www.") and (
                    host != host.lower() or suffix.suffix not in _COMMON_ENDINGS):
                continue
        if len(url) > 8 or "/" in url or "." in url:
            found.setdefault(url, None)
    return list(found)


class _HTMLReader(HTMLParser):
    BLOCK = {"p", "br", "div", "tr", "li", "h1", "h2", "h3", "h4", "table", "td"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.links: list[str] = []
        self.anchors: list[tuple[str, str]] = []  # (visible text, address) of every <a>
        self._open: tuple[str, int] | None = None
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "title"):
            self._skip += 1
        if tag in self.BLOCK:
            self.parts.append("\n")
        a = dict(attrs)
        target = a.get("href") if tag in ("a", "area") else a.get("action") if tag == "form" else None
        if target and re.match(r"https?://", target.strip(), re.IGNORECASE):
            self.links.append(target.strip())
            if tag == "a":
                self._open = (target.strip(), len(self.parts))

    def handle_endtag(self, tag):
        if tag in ("style", "script", "title"):
            self._skip = max(0, self._skip - 1)
        if tag in self.BLOCK:  # else "…is waiting.</p>www.shop.com" becomes the address "waiting.www.shop.com"
            self.parts.append("\n")
        if tag == "a" and self._open:
            target, start = self._open
            self.anchors.append(("".join(self.parts[start:]).strip(), target))
            self._open = None

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def _parsed(html: str) -> _HTMLReader:
    reader = _HTMLReader()
    reader.feed(html)
    reader.close()
    return reader


def read_anchors(html: str) -> list[tuple[str, str]]:
    """(visible text, address) of every link, to compare what is shown with what opens."""
    return _parsed(html).anchors


def read_html(html: str) -> tuple[str, list[str]]:
    """(visible text, link targets) of an HTML document. Nothing is fetched or run."""
    reader = _parsed(html)
    text = re.sub(r"[ \t\xa0]+", " ", "".join(reader.parts))
    return re.sub(r"\s*\n\s*", "\n", text).strip(), list(dict.fromkeys(reader.links))
