"""
Domain parsing and brand-impersonation (typosquatting) detection.

Why this exists: the previous check looked only at the first hostname label
and matched brands as plain substrings. That missed the most common phishing
shape (a brand used as a subdomain: paypal.account-verify.xyz) and flagged
unrelated real sites (motorola.com matched "ola").

How it works:
  1. Split the hostname with the Public Suffix List, so `paypal.com`,
     `paypal.co.uk` and `paypal.evil.xyz` are told apart correctly. The list
     bundled with tldextract is used; nothing is downloaded at runtime.
  2. Fold look-alike characters to a "skeleton" (Cyrillic/Greek homoglyphs,
     digits used as letters, rn -> m, vv -> w, i/l), so paypa1 and pаypal
     (Cyrillic а) compare equal to paypal.
  3. Compare the registrable label, its hyphen-separated tokens and every
     subdomain label against each brand.
"""
from __future__ import annotations

import unicodedata
from urllib.parse import urlparse

import tldextract

_EXTRACT = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)

KNOWN_BRANDS = frozenset({
    "google", "gmail", "facebook", "instagram", "twitter", "amazon",
    "flipkart", "paytm", "phonepe", "gpay", "sbi", "hdfc", "icici",
    "axis", "kotak", "rbi", "irctc", "uidai", "netflix", "microsoft",
    "apple", "paypal", "whatsapp", "telegram", "youtube", "linkedin",
    "uber", "ola", "zomato", "swiggy", "myntra", "snapdeal",
})

# Registrable domains the brands themselves operate that would otherwise
# trip a rule (prefix match or one edit away from the brand).
OFFICIAL_RELATED_DOMAINS = frozenset({
    "amazonaws.com", "googleapis.com", "googleusercontent.com",
    "googleblog.com", "googletagmanager.com", "microsoftonline.com",
    "microsoftedge.com", "paypalobjects.com", "youtu.be",
    "cdninstagram.com", "netflixtechblog.com", "telegra.ph",
})

_CONFUSABLES = str.maketrans({
    # Cyrillic
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x",
    "і": "i", "ј": "j", "ѕ": "s", "ԁ": "d", "һ": "h", "ӏ": "l",
    # Greek
    "α": "a", "ο": "o", "ρ": "p", "ι": "i", "ν": "v", "κ": "k", "τ": "t",
    # Latin look-alikes
    "ɡ": "g", "ı": "i",
    # Digits and symbols used as letters
    "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a",
})


def hostname_from(url_or_host: str) -> str:
    """Lower-cased hostname without scheme, port, path or a leading 'www.'."""
    value = (url_or_host or "").strip()
    if "://" not in value:
        value = "http://" + value
    host = (urlparse(value).hostname or "").rstrip(".")
    return host[4:] if host.startswith("www.") else host


def _decode_idna(label: str) -> str:
    if label.startswith("xn--"):
        try:
            return label.encode("ascii").decode("idna")
        except (UnicodeError, ValueError):
            return label
    return label


def skeleton(text: str) -> str:
    """Fold look-alike characters so visually similar strings compare equal."""
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.translate(_CONFUSABLES)
    return text.replace("rn", "m").replace("vv", "w").replace("i", "l")


def _edit_distance(a: str, b: str) -> int:
    """Damerau-Levenshtein (optimal string alignment) distance."""
    prev2: list[int] = []
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost)
            if i > 1 and j > 1 and ca == b[j - 2] and a[i - 2] == cb:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        prev2, prev = prev, cur
    return prev[-1]


def _near_miss(label_sk: str, brand: str) -> bool:
    """One or two edits away from a long brand, keeping its first letter.

    Short brands (5 letters or fewer) are excluded: one edit away from them
    is usually an ordinary word (gmail/email, kotak/kodak). Requiring the
    same first letter avoids real words like tomato vs zomato.
    """
    if len(brand) < 6 or not label_sk or label_sk[0] != brand[0]:
        return False
    limit = 2 if len(brand) >= 9 else 1
    return 0 < _edit_distance(label_sk, brand) <= limit


def _result(domain: str, brand: str | None, technique: str = "", risk: str = "") -> dict:
    if brand is None:
        return {"is_typosquatting": False, "matched_brand": None, "domain_checked": domain}
    return {
        "is_typosquatting": True,
        "matched_brand": brand,
        "domain_checked": domain,
        "technique": technique,
        "risk": risk,
    }


def check_typosquatting(domain: str) -> dict:
    """Detect a hostname that impersonates a known brand."""
    host = hostname_from(domain)
    parts = _EXTRACT(host)
    if not parts.suffix or not parts.domain:  # IP address, localhost, bare word
        return _result(host, None)

    label = _decode_idna(parts.domain)
    registrable = f"{parts.domain}.{parts.suffix}"
    if registrable in OFFICIAL_RELATED_DOMAINS:
        return _result(host, None)

    if label in KNOWN_BRANDS:
        # The brand's own registrable domain, e.g. paypal.com or google.co.in.
        return {**_result(host, None), "similarity": 100}

    label_sk = skeleton(label)
    tokens = [t for t in label.split("-") if t]

    for brand in sorted(KNOWN_BRANDS):
        brand_sk = skeleton(brand)

        if label_sk == brand_sk:
            return _result(host, brand, "Look-alike characters (homoglyph or digit substitution)",
                           "🔴 HIGH — Visually identical to the official brand domain")

        if any(t == brand or skeleton(t) == brand_sk for t in tokens if t != label):
            return _result(host, brand, "Brand name embedded in domain",
                           "🔴 HIGH — Domain contains brand name but is not the official domain")

        if len(brand) >= 6 and (label_sk.startswith(brand_sk) or label_sk.endswith(brand_sk)):
            return _result(host, brand, "Brand name combined with other words",
                           "🔴 HIGH — Domain contains brand name but is not the official domain")

        if _near_miss(label_sk, brand_sk):
            return _result(host, brand, "Character substitution/addition (typo of the brand)",
                           "🔴 HIGH — Very similar to official brand domain")

    for sub in parts.subdomain.split(".") if parts.subdomain else []:
        sub = _decode_idna(sub)
        for token in [sub, *sub.split("-")]:
            if not token:
                continue
            token_sk = skeleton(token)
            for brand in sorted(KNOWN_BRANDS):
                if token == brand or token_sk == skeleton(brand):
                    return _result(host, brand, f"Brand used as a subdomain of an unrelated domain ({registrable})",
                                   "🔴 HIGH — Brand appears only in the subdomain, the real owner is a different domain")

    return _result(host, None)


def registrable_domain(host: str) -> str:
    """Organizational (registrable) domain, e.g. 'mail.google.co.in' -> 'google.co.in'.
    Empty for IP addresses and names without a public suffix."""
    parts = _EXTRACT(hostname_from(host or ""))
    return f"{parts.domain}.{parts.suffix}".lower() if parts.domain and parts.suffix else ""
