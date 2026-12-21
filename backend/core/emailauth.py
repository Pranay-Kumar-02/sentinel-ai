"""
Email authentication from evidence, not guesses.

Three sources, in order of how much they say about *this* message:

1. The receiving server's verdict: the topmost Authentication-Results header
   (RFC 8601). The receiving mail server evaluated SPF/DKIM/DMARC against the
   real connecting IP, which pasted content cannot reproduce. Headers lower
   down could have been written by the sender, so only the topmost is used.
2. DKIM signatures verified here (dkimpy), using the selector and domain the
   signature itself names. Copying an email often changes whitespace, so a
   failed verification is weak evidence of forgery.
3. The sender domain's published policy (SPF/DMARC DNS records). This says
   whether the domain *can* be spoofed, not whether this message *was*.

Statuses use RFC 8601 result words (pass, fail, softfail, neutral, none,
temperror, permerror) plus "not_checked" when there is no evidence either way.
"""
from __future__ import annotations

import asyncio
import re

import dkim
import dns.asyncresolver
import dns.exception
import dns.resolver

from core.domain import registrable_domain

DNS_TIMEOUT = 3.0
_RESULT_WORDS = {"pass", "fail", "softfail", "neutral", "none", "temperror", "permerror", "policy", "hardfail"}


# ── Authentication-Results parsing (RFC 8601) ─────────────────────────────────
def _strip_comments(value: str) -> tuple[str, list[str]]:
    """Remove (comments), keeping them; handles one level of nesting."""
    comments, out, depth, buf = [], [], 0, []
    for ch in value:
        if ch == "(":
            depth += 1
            if depth == 1:
                buf = []
                continue
        elif ch == ")" and depth:
            depth -= 1
            if depth == 0:
                comments.append("".join(buf).strip())
                continue
        (buf if depth else out).append(ch)
    return "".join(out), comments


def parse_authentication_results(value: str) -> dict:
    """Parse one Authentication-Results header value.

    Returns {"authserv_id": str, "results": {method: [ {result, props, reason} ]}}.
    Unknown or malformed parts are skipped rather than guessed at.
    """
    text, _ = _strip_comments(" ".join((value or "").split()))
    parts = [p.strip() for p in text.split(";")]
    authserv = parts[0].split()[0] if parts and parts[0] else ""
    results: dict[str, list[dict]] = {}
    for part in parts[1:]:
        if not part or part.lower() == "none":
            continue
        tokens = re.findall(r'[\w.\-/]+=(?:"[^"]*"|\S+)', part)
        if not tokens:
            continue
        method, _, result = tokens[0].partition("=")
        method, result = method.lower().split("/")[0], result.strip('"').lower()
        if result not in _RESULT_WORDS:
            continue
        props, reason = {}, None
        for tok in tokens[1:]:
            key, _, val = tok.partition("=")
            val = val.strip('"')
            if key.lower() == "reason":
                reason = val
            else:
                props[key.lower()] = val
        results.setdefault(method, []).append({"result": result, "props": props, "reason": reason})
    return {"authserv_id": authserv, "results": results}


def receiver_verdict(ar_headers: list[str]) -> dict | None:
    """The receiving server's results from the topmost Authentication-Results."""
    for value in ar_headers or []:
        parsed = parse_authentication_results(value)
        if parsed["results"]:
            return parsed
    return None


def _received_spf(value: str) -> str | None:
    word = (value or "").strip().split(" ", 1)[0].lower()
    return word if word in _RESULT_WORDS else None


# ── DKIM verification ─────────────────────────────────────────────────────────
def _dns_txt(name: bytes, timeout: float = DNS_TIMEOUT) -> bytes | None:
    """TXT lookup for dkimpy (runs in a worker thread)."""
    try:
        resolver = dns.resolver.Resolver()
        resolver.lifetime = timeout
        answer = resolver.resolve(name.decode().rstrip("."), "TXT")
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return None
    except dns.exception.DNSException as exc:
        raise dkim.DnsTimeoutError(str(exc)) from exc
    return b"".join(b"".join(r.strings) for r in answer)


def _to_crlf(raw: bytes) -> bytes:
    return raw if b"\r\n" in raw else raw.replace(b"\n", b"\r\n")


def verify_dkim_signatures(raw: bytes, dnsfunc=_dns_txt) -> list[dict]:
    """Verify every DKIM-Signature in the message. Blocking: call via a thread."""
    raw = _to_crlf(raw)
    count = len(re.findall(rb"(?im)^dkim-signature:", raw))
    out = []
    for idx in range(count):
        checker = dkim.DKIM(raw)
        try:
            ok = checker.verify(idx=idx, dnsfunc=dnsfunc)
            status, error = ("pass" if ok else "fail"), None
        except dkim.DnsTimeoutError as exc:
            status, error = "temperror", f"DNS lookup failed: {exc}"
        except dkim.KeyFormatError as exc:
            status, error = "permerror", f"Published key unusable: {exc}"
        except dkim.ValidationError as exc:
            # Body hash mismatch means the content changed after signing (RFC 8601: fail);
            # other validation errors are malformed signatures (permerror).
            status = "fail" if "body hash" in str(exc).lower() else "permerror"
            error = str(exc)
        except dkim.DKIMException as exc:
            status, error = "permerror", str(exc)
        domain = (checker.domain or b"").decode(errors="replace") or None
        selector = (checker.selector or b"").decode(errors="replace") or None
        out.append({"status": status, "domain": domain, "selector": selector, "error": error})
    return out


# ── Domain policy (DNS) ───────────────────────────────────────────────────────
async def _txt_records(name: str) -> list[str] | None:
    """TXT strings, [] when the name has none, None when the lookup failed."""
    resolver = dns.asyncresolver.Resolver()
    resolver.lifetime = DNS_TIMEOUT
    try:
        answer = await resolver.resolve(name, "TXT")
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    except dns.exception.DNSException:
        return None
    return [b"".join(r.strings).decode(errors="replace") for r in answer]


async def domain_policy(from_domain: str, envelope_domain: str | None) -> dict:
    """Published SPF (for the envelope sender) and DMARC (for the From domain)."""
    spf_domain = envelope_domain or from_domain
    org = organizational_domain(from_domain)
    spf_txt, dmarc_txt = await asyncio.gather(_txt_records(spf_domain), _txt_records(f"_dmarc.{from_domain}"))
    if dmarc_txt == [] and org != from_domain:  # RFC 7489 §6.6.3: fall back to the organizational domain
        dmarc_txt = await _txt_records(f"_dmarc.{org}")

    spf = next((t for t in spf_txt or [] if t.lower().startswith("v=spf1")), None)
    dmarc = next((t for t in dmarc_txt or [] if t.upper().startswith("V=DMARC1")), None)
    policy = None
    if dmarc:
        match = re.search(r"(?i)\bp\s*=\s*(\w+)", dmarc)
        policy = match.group(1).lower() if match else None
    return {
        "spf": {"domain": spf_domain, "status": "unknown" if spf_txt is None else ("present" if spf else "missing"),
                "record": spf},
        "dmarc": {"domain": from_domain, "status": "unknown" if dmarc_txt is None else ("present" if dmarc else "missing"),
                  "record": dmarc, "policy": policy},
    }


# ── Combined assessment ───────────────────────────────────────────────────────
def organizational_domain(domain: str | None) -> str:
    """Registrable domain, or the full name when it has no public suffix
    (internal names, reserved test TLDs) so different names never compare equal."""
    d = (domain or "").strip().strip(".").lower()
    return registrable_domain(d) or d


def aligned(domain_a: str | None, domain_b: str | None) -> bool:
    """DMARC relaxed alignment: same organizational domain."""
    a, b = organizational_domain(domain_a), organizational_domain(domain_b)
    return bool(a) and a == b


async def assess(raw_email: str, msg, from_domain: str) -> dict:
    """SPF / DKIM / DMARC status for one message, each with its evidence."""
    receiver = receiver_verdict(msg.get_all("Authentication-Results", []))
    rcv = receiver["results"] if receiver else {}
    source = f"Authentication-Results from {receiver['authserv_id']}" if receiver else None

    return_path = re.search(r"@([\w.\-]+)", msg.get("Return-Path", "") or "")
    envelope_domain = return_path.group(1).lower() if return_path else None

    signatures, policy = await asyncio.gather(
        asyncio.to_thread(verify_dkim_signatures, raw_email.encode("utf-8", errors="replace")),
        domain_policy(from_domain, envelope_domain) if from_domain else asyncio.sleep(0, result=None),
    )

    # SPF: only the receiving server knows the connecting IP.
    if "spf" in rcv:
        r = rcv["spf"][0]
        spf = {"status": r["result"], "source": source,
               "detail": f"Receiving server: SPF {r['result']} for {r['props'].get('smtp.mailfrom', 'the envelope sender')}"}
    elif (word := _received_spf(msg.get("Received-SPF", ""))):
        spf = {"status": word, "source": "Received-SPF header", "detail": f"Received-SPF header says {word}"}
    else:
        spf = {"status": "not_checked", "source": None,
               "detail": "No receiving-server SPF result in the message. SPF needs the connecting IP, "
                         "which pasted content can't provide reliably."}

    # DKIM: local verification, with the receiving server's result alongside.
    aligned_pass = [s for s in signatures if s["status"] == "pass" and aligned(s["domain"], from_domain)]
    if aligned_pass:
        dkim_status, dkim_detail = "pass", f"Signature by {aligned_pass[0]['domain']} verified here and matches the From domain"
    elif any(s["status"] == "pass" for s in signatures):
        d = next(s["domain"] for s in signatures if s["status"] == "pass")
        dkim_status, dkim_detail = "pass", f"Signature by {d} verified here, but {d} is not the From domain ({from_domain})"
    elif signatures:
        s = signatures[0]
        dkim_status = s["status"]
        dkim_detail = (f"Signature by {s['domain']} did not verify. Copying an email often changes it slightly, "
                       "so this alone does not show forgery." if s["status"] == "fail"
                       else f"Signature by {s['domain']} could not be checked: {s['error']}")
    else:
        dkim_status, dkim_detail = "none", "The message has no DKIM signature"
    if "dkim" in rcv:
        best = next((r for r in rcv["dkim"] if r["result"] == "pass"), rcv["dkim"][0])
        dkim_detail += f". Receiving server: DKIM {best['result']} ({best['props'].get('header.d') or best['props'].get('header.i', '?')})"
        if not aligned_pass:  # the receiver saw the original bytes; prefer its verdict
            dkim_status = best["result"]
    dkim_result = {"status": dkim_status, "detail": dkim_detail, "signatures": signatures,
                   "source": "DKIM verification (dkimpy)" + (f" + {source}" if "dkim" in rcv else "")}

    # DMARC: receiver's verdict; otherwise pass only via aligned DKIM verified here.
    if "dmarc" in rcv:
        r = rcv["dmarc"][0]
        dmarc = {"status": r["result"], "source": source,
                 "detail": f"Receiving server: DMARC {r['result']} for {r['props'].get('header.from', from_domain)}"}
    elif aligned_pass:
        dmarc = {"status": "pass", "source": "DKIM verification (dkimpy)",
                 "detail": "Passes DMARC through an aligned, verified DKIM signature"}
    else:
        dmarc = {"status": "not_checked", "source": None,
                 "detail": "No receiving-server DMARC result, and no aligned DKIM signature verified here"}

    return {"spf": spf, "dkim": dkim_result, "dmarc": dmarc, "domain_policy": policy,
            "receiver": receiver["authserv_id"] if receiver else None}
