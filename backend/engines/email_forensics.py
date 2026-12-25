import re
import httpx
from datetime import UTC, datetime
from email import message_from_string
from email.header import decode_header

from core.netguard import is_public_ip
from core import emailauth
from core.domain import check_typosquatting, hostname_from
from core.errors import public_error
from core.fileparts import misleading_link, risky_names
from core.findings import Finding
from core.urls import extract_urls, read_anchors, read_html


# ── HELPERS ────────────────────────────────────────────────────────────────────
def decode_mime_header(value: str) -> str:
    """Decode encoded email headers like =?UTF-8?B?...?="""
    if not value:
        return ""
    try:
        parts = decode_header(value)
        decoded = []
        for part, encoding in parts:
            if isinstance(part, bytes):
                decoded.append(part.decode(encoding or "utf-8", errors="replace"))
            else:
                decoded.append(str(part))
        return " ".join(decoded)
    except:
        return str(value)


def extract_ip_from_received(received: str) -> str:
    """Extract IP address from a Received header."""
    ip_pattern = r'\b(?:\d{1,3}\.){3}\d{1,3}\b'
    ips = re.findall(ip_pattern, received)
    public_ips = [ip for ip in ips if is_public_ip(ip)]
    return public_ips[0] if public_ips else (ips[0] if ips else None)


def _part_text(part) -> str:
    payload = part.get_payload(decode=True)
    if payload is None:
        return str(part.get_payload())
    try:
        return payload.decode(part.get_content_charset() or "utf-8", errors="replace")
    except LookupError:  # a charset name Python does not know
        return payload.decode("utf-8", errors="replace")


def read_body(msg) -> tuple[str, list[str]]:
    """(text, links) of the message. Most phishing mail is HTML only, and a link's
    real target is in the HTML even when the text shows another address."""
    plain, html_text, links = [], [], []
    for part in msg.walk():
        if part.is_multipart() or part.get_content_disposition() == "attachment":
            continue
        kind = part.get_content_type()
        if kind == "text/html":
            text, targets = read_html(_part_text(part))
            html_text.append(text)
            links += targets
        elif kind == "text/plain":
            plain.append(_part_text(part))
    body = "\n".join(plain).strip() or "\n".join(html_text).strip()
    return body, list(dict.fromkeys(links + extract_urls(body)))


def read_parts(msg) -> tuple[list[tuple[str, str]], list[str]]:
    """(links with their visible text, names of attached files)."""
    anchors, names = [], []
    for part in msg.walk():
        if part.is_multipart():
            continue
        name = decode_mime_header(part.get_filename() or "")
        if name:
            names.append(name)
        elif part.get_content_type() == "text/html" and part.get_content_disposition() != "attachment":
            anchors += read_anchors(_part_text(part))
    return anchors, names


# ── IP GEOLOCATION ─────────────────────────────────────────────────────────────
async def geolocate_ip(ip: str) -> dict:
    """Geolocate an IP address."""
    # The IP comes from headers in a user-supplied email: only send it to the
    # geolocation API if it is really a public IP address.
    if not ip or not is_public_ip(ip):
        return {}
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            res = await client.get(
                f"http://ip-api.com/json/{ip}?fields=status,country,regionName,city,isp,org,proxy,hosting"
            )
            if res.status_code == 200:
                data = res.json()
                if data.get("status") == "success":
                    return {
                        "ip":       ip,
                        "country":  data.get("country", "Unknown"),
                        "city":     data.get("city", "Unknown"),
                        "isp":      data.get("isp", "Unknown"),
                        "is_proxy": data.get("proxy", False),
                        "is_hosting": data.get("hosting", False),
                    }
    except:
        pass
    return {"ip": ip}


# ── HEADER CHAIN PARSER ────────────────────────────────────────────────────────
def parse_received_headers(received_headers: list) -> list:
    """Parse Received headers to trace email path."""
    hops = []
    for i, header in enumerate(reversed(received_headers)):
        hop = {
            "hop":       i + 1,
            "raw":       header,
            "from_host": None,
            "by_host":   None,
            "ip":        None,
            "timestamp": None,
            "protocol":  None,
        }

        # Extract from/by
        from_match = re.search(r'from\s+([^\s]+)', header, re.IGNORECASE)
        by_match   = re.search(r'by\s+([^\s]+)',   header, re.IGNORECASE)
        if from_match: hop["from_host"] = from_match.group(1)
        if by_match:   hop["by_host"]   = by_match.group(1)

        # Extract IP
        hop["ip"] = extract_ip_from_received(header)

        # Extract timestamp
        time_patterns = [
            r'\d{1,2}\s+\w+\s+\d{4}\s+\d{2}:\d{2}:\d{2}',
            r'\w+,\s+\d{1,2}\s+\w+\s+\d{4}\s+\d{2}:\d{2}:\d{2}',
        ]
        for pattern in time_patterns:
            match = re.search(pattern, header)
            if match:
                hop["timestamp"] = match.group(0)
                break

        # Protocol
        if "SMTP" in header.upper():   hop["protocol"] = "SMTP"
        if "ESMTP" in header.upper():  hop["protocol"] = "ESMTP"
        if "HTTPS" in header.upper():  hop["protocol"] = "HTTPS"

        hops.append(hop)
    return hops


# ── DISPLAY NAME SPOOF CHECK ───────────────────────────────────────────────────
def check_display_name_spoof(from_header: str, reply_to: str) -> dict:
    """Detect display name spoofing."""
    issues = []

    # Extract display name and email
    display_match = re.match(r'^"?([^"<]+)"?\s*<([^>]+)>', from_header or "")
    if display_match:
        display_name = display_match.group(1).strip()
        email_addr   = display_match.group(2).strip()
        email_domain = email_addr.split("@")[-1] if "@" in email_addr else ""

        # Check if display name mentions a brand but email domain doesn't match
        known_brands = {
            "paypal": "paypal.com", "amazon": "amazon.com", "google": "google.com",
            "microsoft": "microsoft.com", "apple": "apple.com", "netflix": "netflix.com",
            "sbi": "sbi.co.in", "hdfc": "hdfcbank.com", "icici": "icicibank.com",
            "paytm": "paytm.com", "facebook": "facebook.com", "instagram": "instagram.com",
            "rbi": "rbi.org.in", "irctc": "irctc.co.in",
        }

        for brand, official_domain in known_brands.items():
            if brand.lower() in display_name.lower():
                # FIX: was a substring test, so 'paypal.com.evil.ru' passed as PayPal.
                if emailauth.organizational_domain(email_domain) != official_domain:
                    issues.append({
                        "type":    "DISPLAY_NAME_SPOOF",
                        "detail":  f"Display name '{display_name}' mentions '{brand}' but email is from '{email_domain}'",
                        "risk":    "🔴 HIGH — Classic phishing technique",
                        "brand":   brand,
                        "official_domain": official_domain,
                    })

        # Reply-to mismatch
        if reply_to and reply_to.strip() and reply_to.strip() != from_header.strip():
            reply_domain = reply_to.split("@")[-1].strip(">").strip() if "@" in reply_to else ""
            if reply_domain and email_domain and emailauth.organizational_domain(reply_domain) != emailauth.organizational_domain(email_domain):
                issues.append({
                    "type":   "REPLY_TO_MISMATCH",
                    "detail": f"From domain '{email_domain}' ≠ Reply-To domain '{reply_domain}'",
                    "risk":   "🔴 HIGH — Replies go to a different domain than sender",
                })

    return {
        "issues_found": len(issues) > 0,
        "issues":       issues,
        "display_name": display_match.group(1).strip() if display_match else None,
        "email_address": display_match.group(2).strip() if display_match else from_header,
    }


# ── SCORING ───────────────────────────────────────────────────────────────────
# Each signal becomes a finding (core/findings.py) with a weight for the
# legacy 0-100 score. Weights reflect how much the signal says about *this*
# message: a receiving server's DMARC failure says a lot; a domain without a
# DMARC record says only that spoofing it is possible.
_SOURCE_SENTINEL = "Sentinel email analysis"


def _signal(weight, **kw) -> dict:
    kw.setdefault("limitations", "")
    kw.setdefault("false_positive_notes", "")
    return {"_weight": weight, **kw}


# A finding about an attachment or a link, by (severity, confidence).
_PART_WEIGHT = {("high", "high"): 50, ("high", "medium"): 30, ("medium", "medium"): 25}


def score_email(auth: dict, spoof: dict, body_urls: list, sender_domain: str, geo: dict,
                anchors: list | None = None, attachments: list | None = None) -> list[dict]:
    out = [_signal(_PART_WEIGHT.get((f["severity"], f["confidence"]), 5), **{**f, "source": _SOURCE_SENTINEL})
           for f in risky_names(attachments or [], "email")]
    # Newsletters count clicks through another domain, so this alone does not raise the verdict.
    out += [_signal(30 if f["severity"] == "high" else 10, **{**f, "source": _SOURCE_SENTINEL})
            for f in misleading_link(anchors or [], "link in the email")]
    spf, dkim_r, dmarc = auth["spf"], auth["dkim"], auth["dmarc"]
    receiver = auth.get("receiver")

    if dmarc["status"] == "fail":
        out.append(_signal(40,
            category="authentication", title=f"Message failed DMARC for {sender_domain}", entity=sender_domain,
            severity="high", confidence="high", confidence_reason=f"verdict recorded by the receiving server ({receiver})",
            source=dmarc["source"] or _SOURCE_SENTINEL,
            explanation="Neither SPF nor DKIM proved that this message came from the domain in the From address.",
            recommendation="Treat the sender as unverified. Do not act on requests for money, logins or data.",
            false_positive_notes="Forwarding and mailing lists can break DMARC for genuine mail.",
            evidence={"dmarc": dmarc["status"], "spf": spf["status"], "dkim": dkim_r["status"]}))
    elif dmarc["status"] != "pass" and spf["status"] in ("fail", "softfail", "hardfail"):
        hard = spf["status"] != "softfail"
        out.append(_signal(20 if hard else 10,
            category="authentication", title=f"SPF {spf['status']} for the sending server", entity=sender_domain,
            severity="medium", confidence="high" if spf["source"] else "medium",
            confidence_reason=f"result recorded by {spf['source']}",
            source=spf["source"] or _SOURCE_SENTINEL,
            explanation="The server that delivered this message is not authorised to send for the envelope sender's domain.",
            recommendation="Check the sender through another channel before trusting the message.",
            false_positive_notes="Forwarded mail commonly fails SPF.",
            evidence={"spf": spf["status"]}))

    if dkim_r["status"] == "none" and dmarc["status"] != "pass":
        out.append(_signal(5,
            category="authentication", title="Message is not DKIM-signed", entity=sender_domain,
            severity="low", confidence="high", confidence_reason="no DKIM-Signature header in the message",
            source="DKIM verification (dkimpy)",
            explanation="Nothing cryptographically ties this message to the sender's domain. Most legitimate bulk senders sign their mail.",
            recommendation="Weigh together with the other findings.",
            false_positive_notes="Some small or internal mail servers do not sign."))
    elif dkim_r["status"] == "fail" and dmarc["status"] != "pass":
        out.append(_signal(5,
            category="authentication", title="DKIM signature did not verify", entity=sender_domain,
            severity="medium", confidence="low",
            confidence_reason="verified locally on pasted text; copying an email often alters it",
            source=dkim_r["source"], explanation=dkim_r["detail"],
            recommendation="If possible, paste the original source (\"Show original\" / \"View source\") and re-check.",
            evidence={"signatures": dkim_r.get("signatures", [])}))

    policy = (auth.get("domain_policy") or {}).get("dmarc") or {}
    if policy.get("status") == "missing" and dmarc["status"] != "pass":
        out.append(_signal(5,
            category="domain_policy", title=f"{sender_domain} publishes no DMARC policy", entity=sender_domain,
            severity="low", confidence="high", confidence_reason="DNS lookup of the _dmarc record",
            source="DNS", explanation="Receivers are not told to reject mail that fakes this domain, so it is easier to spoof.",
            recommendation="On its own this does not mean this message is fake.",
            limitations="Describes the domain, not this message."))

    for issue in spoof.get("issues", []):
        if issue["type"] == "DISPLAY_NAME_SPOOF":
            out.append(_signal(30,
                category="impersonation", title=f"Sender name claims to be {issue['brand']} but the address is not", entity=spoof.get("email_address") or sender_domain,
                severity="high", confidence="medium",
                confidence_reason=f"display name mentions '{issue['brand']}', address domain is not {issue['official_domain']}",
                source=_SOURCE_SENTINEL, explanation=issue["detail"] + ". Mail apps often show only the name.",
                recommendation=f"Contact {issue['brand']} only through its official app or website.",
                false_positive_notes="Brands sometimes send through partner domains; the brand list has 14 names.",
                evidence={"display_name": spoof.get("display_name"), "address": spoof.get("email_address")}))
        elif issue["type"] == "REPLY_TO_MISMATCH":
            out.append(_signal(10,
                category="routing", title="Replies go to a different domain than the sender", entity=sender_domain,
                severity="medium", confidence="high", confidence_reason="From and Reply-To headers in the message",
                source=_SOURCE_SENTINEL, explanation=issue["detail"],
                recommendation="Check the Reply-To address before replying, especially to requests for payment.",
                false_positive_notes="Newsletters and support systems often use a separate reply domain."))

    seen = set()
    for url in body_urls:
        host = hostname_from(url)
        if not host or host in seen:
            continue
        seen.add(host)
        typo = check_typosquatting(host)
        if typo.get("is_typosquatting"):
            out.append(_signal(25,
                category="impersonation", title=f"Link to a look-alike of '{typo['matched_brand']}'", entity=host,
                severity="high", confidence="medium", confidence_reason=typo.get("technique", "look-alike analysis"),
                source="Sentinel look-alike analysis",
                explanation=f"The email links to {host}, which imitates {typo['matched_brand']}.",
                recommendation="Do not open the link or enter information on it.",
                evidence={"url": url, "technique": typo.get("technique")}))
        elif re.fullmatch(r"[\d.]+|\[[0-9a-fA-F:.]+\]", host):
            out.append(_signal(15,
                category="infrastructure", title="Link points to a bare IP address", entity=host,
                severity="medium", confidence="medium", confidence_reason="URL host is an IP address, not a name",
                source=_SOURCE_SENTINEL,
                explanation="Legitimate services almost always link to named domains; bare IPs avoid domain reputation checks.",
                recommendation="Do not open the link.", evidence={"url": url}))

    if geo.get("is_proxy"):
        out.append(_signal(5,
            category="infrastructure", title="Originating IP is a known proxy or VPN", entity=str(geo.get("ip") or ""),
            severity="low", confidence="low",
            confidence_reason="originating IP comes from headers the sender can write",
            source="ip-api.com", explanation="The first hop in the headers is a proxy or VPN exit.",
            recommendation="Weigh together with the other findings.",
            limitations="Received headers below the recipient's own servers can be forged."))
    return out


# ── MASTER EMAIL FORENSICS FUNCTION ───────────────────────────────────────────
async def analyze_email_headers(raw_email: str) -> dict:
    """
    Full email header forensics analysis.
    Accepts raw email source (headers + body).
    """
    try:
        # Parse email
        msg = message_from_string(raw_email)

        # Extract key headers
        from_header    = decode_mime_header(msg.get("From", ""))
        to_header      = decode_mime_header(msg.get("To", ""))
        subject        = decode_mime_header(msg.get("Subject", ""))
        date           = msg.get("Date", "")
        reply_to       = msg.get("Reply-To", "")
        message_id     = msg.get("Message-ID", "")
        received_hdrs  = msg.get_all("Received", [])
        spf_result     = msg.get("Received-SPF", "")
        dkim_result    = msg.get("DKIM-Signature", "")
        dmarc_result   = msg.get("Authentication-Results", "")
        x_mailer       = msg.get("X-Mailer", "")
        x_originating  = msg.get("X-Originating-IP", "")

        # Extract sender domain
        sender_email  = re.search(r'<([^>]+)>', from_header)
        sender_domain = sender_email.group(1).split("@")[-1] if sender_email else ""
        if not sender_domain and "@" in from_header:
            sender_domain = from_header.split("@")[-1].strip()

        body, body_urls = read_body(msg)
        anchors, attachments = read_parts(msg)

        # Parse received header chain
        hop_chain = parse_received_headers(received_hdrs)

        # Geolocate originating IP
        orig_ip  = x_originating or (hop_chain[0]["ip"] if hop_chain else None)
        geo_data = await geolocate_ip(orig_ip) if orig_ip else {}

        # Authentication from evidence (core/emailauth.py): the receiving
        # server's Authentication-Results, DKIM signatures verified here, and
        # the domain's published policy.
        # FIX: previously DKIM was "checked" by guessing three selector names
        # (real senders such as Gmail use others, so legitimate mail scored
        # "No DKIM"), the receiving server's results were ignored, and DNS
        # errors were reported as internal errors.
        sender_domain = sender_domain.strip().strip(">").lower()
        auth = await emailauth.assess(raw_email, msg, sender_domain)

        # Display name / Reply-To checks
        spoof_check = check_display_name_spoof(from_header, reply_to)

        auth_results = {
            "spf_header":  spf_result,
            "dkim_header": "Present" if dkim_result else "Not found in headers",
            "dmarc_header": dmarc_result,
        }

        retrieved_at = datetime.now(UTC).isoformat(timespec="seconds")
        signals = score_email(auth, spoof_check, body_urls, sender_domain, geo_data, anchors, attachments)
        risk_flags = [f["title"] for f in signals]
        risk_score = sum(f.pop("_weight") for f in signals)
        findings = [Finding(retrieved_at=retrieved_at, **f).to_dict() for f in signals]

        risk_score = min(risk_score, 100)
        overall_verdict = (
            "CRITICAL"   if risk_score >= 70 else
            "DANGEROUS"  if risk_score >= 50 else
            "SUSPICIOUS" if risk_score >= 25 else
            "SAFE"
        )

        return {
            "parsed_headers": {
                "from":        from_header,
                "to":          to_header,
                "subject":     subject,
                "date":        date,
                "reply_to":    reply_to,
                "message_id":  message_id,
                "x_mailer":    x_mailer,
                "x_originating_ip": x_originating,
            },
            "sender_domain":     sender_domain,
            "hop_chain":         hop_chain,
            "originating_ip":    orig_ip,
            "geo_location":      geo_data,
            "authentication": {
                "spf":   auth["spf"],
                "dkim":  auth["dkim"],
                "dmarc": auth["dmarc"],
                "domain_policy": auth["domain_policy"],
                "receiver": auth["receiver"],
                "headers": auth_results,
            },
            "findings":          findings,
            "retrieved_at":      retrieved_at,
            "display_name_analysis": spoof_check,
            "body_urls":         body_urls,
            "attachments":       attachments[:50],
            "body_preview":      body[:500] if body else "",
            "risk_score":        risk_score,
            "risk_flags":        risk_flags,
            "overall_verdict":   overall_verdict,
            "hop_count":         len(hop_chain),
        }

    except Exception as e:
        return {
            "error":           public_error(e, 'forensics'),
            "overall_verdict": "UNKNOWN",
            "risk_score":      0,
            "risk_flags":      [],
        }