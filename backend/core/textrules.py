"""
Rule-based assessment of a message or URL, independent of the LLM.

Always computed and reported. It decides the verdict only when AI analysis
did not produce one (no key configured, or the provider failed), so the
scanner still gives an answer offline without letting rule false positives
override a working AI verdict.

Rules can show that something looks wrong; they cannot show that something
is safe. The verdict is therefore never SAFE: with no warning signs it stays
UNKNOWN and says so plainly.
"""
from __future__ import annotations

import ipaddress
import re
from datetime import UTC, datetime

from core import scamscripts
from core.domain import (
    OFFICIAL_RELATED_DOMAINS,
    check_typosquatting,
    hostname_from,
    is_official,
    registrable_domain,
)
from core.findings import Finding

SOURCE = "Sentinel rules"

URL_SHORTENERS = frozenset({
    "bit.ly", "tinyurl.com", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at",
    "tiny.cc", "ow.ly", "t.ly", "rebrand.ly", "s.id", "v.gd", "shorte.st",
})

_CREDENTIAL_WORDS = ("otp", "password", "kyc", "pan card", "aadhar", "aadhaar", "credit card", "bank account")

# Patterns below were derived from the dev half of docs/eval/scam-*.md (real,
# CC BY 4.0 labelled messages) and checked on the held-out half once.
_MONEY = r"(?:[£$€₹]\s?\d[\d,]*|\b(?:rs\.?|inr|usd|gbp|eur)\s?\d[\d,]*|\b\d[\d,]*\s?(?:lakh|lac|crore|crores|pounds|dollars|euros?|rupees))"
_PRIZE = re.compile(
    r"\b(won|winner|awarded|selected|chosen|guaranteed|congrat\w*|claim|entitled)\b[^\n]{0,80}"
    r"(\b(prize|cash|award|reward|jackpot|lottery|lucky\s+draw|holiday|voucher|gift\s+card|bonus|ipod|iphone|laptop)\b|" + _MONEY + r")"
    r"|(\b(prize|cash|award|reward|jackpot|lottery|lucky\s+draw)\b|" + _MONEY + r")[^\n]{0,80}\b(won|winner|awarded|claim|collect|await\w*)\b",
    re.IGNORECASE,
)
_ACCOUNT_THREAT = re.compile(
    r"\b(your|ur|this)\b[^.\n]{0,25}"
    r"\b(account|card|atm|wallet|mailbox|e-?mail|sim|number|kyc|upi|pan|aadhaa?r|access|service)\b[^.\n]{0,60}"
    r"\b(blocked|bl0cked|suspended|de-?activated|deactivated|locked|on\s+hold|limited|restricted|closed|terminated|"
    r"disabled|expired?|expiring|outdated|blacklisted|compromised|frozen|hold)\b",
    re.IGNORECASE,
)
_ACTION_DEMAND = re.compile(
    r"\b(verify|confirm|update|validate|re-?activate|reactivate|unlock|restore|re-?validate|complete|upgrade|"
    r"log\s?-?in\s+to|sign\s?-?in\s+to|logon\s+to)[ \t]+(?:your|ur)[ \t]+(?:[\w-]+[ \t]+){0,2}?"
    r"(account|information|info|details|identity|mailbox|e-?mail|password|billing|payment|card|kyc|profile|"
    r"wallet|records?|credentials?|access|login)\b",
    re.IGNORECASE,
)
_CALLBACK = re.compile(
    r"(\b(call|contact|dial|ring|whatsapp|text|reply)\b[^.\n]{0,40}(\+?\d[\d\s-]{8,}\d)|"
    r"\b(customer\s+care|helpline|toll\s*-?\s*free)\b[^.\n]{0,30}(\+?\d[\d\s-]{8,}\d))",
    re.IGNORECASE,
)
_PAYMENT_CONTEXT = re.compile(
    r"\b(charged|debited|deducted|transaction|txn|purchase[ds]?|order|refund|payment|billing|kyc|account|card|atm|"
    r"wallet|delivery|parcel|package|prize|award|won|winner|loan)\b", re.IGNORECASE,
)
_PREMIUM_RATE = re.compile(
    r"(\b09\d{8,9}\b|\b\d{2,3}\s?p\s?(?:pm|/min|/msg|/wk)\b|\b\d+p(?:pm|/min|/msg)\b|\b1x\d{2,3}p\b|"
    r"\b(?:txt|text|send|reply)\b\s+\w{2,12}\s+(?:to|2)\s+\d{5}\b)",
    re.IGNORECASE,
)
_DELIVERY = re.compile(
    r"\b(parcel|package|delivery|shipment|courier|consignment)\b[^.\n]{0,80}"
    r"\b(unable|failed|missed|could\s+not|couldn'?t|held|on\s+hold|pending|re-?schedule|re-?deliver|undeliver\w*|incorrect|customs)\b",
    re.IGNORECASE,
)
# "Pay now or we take you to court": both halves are needed, close together.
_PAY_OR = re.compile(
    r"\b(?:pay(?:ment)?|settle|clear|remit|invoice|dues?|overdue|outstanding)\b.{0,160}?"
    r"\b(?:legal\s+(?:action|proceedings|notice|steps)|court|lawsuit|sue\s+you|debt\s+collect\w*|collections?\s+agency|bailiffs?)\b"
    r"|\b(?:legal\s+(?:action|proceedings|notice|steps)|lawsuit)\b.{0,160}?\b(?:pay\b|payment|settle|overdue|outstanding)",
    re.IGNORECASE | re.DOTALL,
)
# Digits standing in for letters inside a word: BL0CKED, F1VE, T0DAY, PAYPA1.
_LEET = re.compile(r"(?<![\w#./=@-])(?<!code )(?<!CODE )(?<!Code )[A-Z]{1,8}[015][A-Z]{1,8}(?:[015][A-Z]{1,8})?(?:'S)?(?![\w@.])")
_HEXLIKE = re.compile(r"^[A-F0-9]+$")
_LIST_FOOTER = re.compile(r"\b(unsubscribe|subscription|newsletter|mailing\s+list|preferences|opt[\s-]?out|"
                          r"list[\s-]?info|manage\s+your)\b", re.IGNORECASE)
_SECOND_PERSON = re.compile(r"\b(you|your|you've|you're|ur|u)\b", re.IGNORECASE)
_PREMIUM_LURE = re.compile(r"\b(congrat\w*|urgent|private|claim|won|award\w*|points|expires?|guaranteed|selected|"
                           r"landline|prize|winner|fancy|await\w*)\b", re.IGNORECASE)
# A prize lure needs a way to respond; "you got Rs 200 cashback" alone is a receipt.
_WAY_TO_REPLY = re.compile(r"https?://|www\.|@|\b\d{5}|\b(call|txt|text|reply|contact|e-?mail|click|visit|send|whatsapp|check)\b", re.IGNORECASE)
_MAILBOX_LURE = re.compile(
    r"\b(mailbox|e-?mail|inbox|storage|quota|account)\b[^.\n]{0,60}"
    r"\b(almost\s+full|full|exceed\w*|over\s+(?:the\s+)?limit|limit\s+(?:reached|exceeded)|quota|stuck|unreceived|"
    r"undelivered|could\s+not\s+be\s+delivered|quarantine\w*|shut\s?down|disconnect\w*|pending\s+messages|"
    r"will\s+be\s+(?:closed|deleted|deactivated|suspended))\b"
    r"|\b(\d+)\s+(?:unreceived|undelivered|pending|incoming)\s+(?:e-?mails?|messages)\b",
    re.IGNORECASE,
)
_FROM = re.compile(r"^\s*from:\s*\"?([^\"<\n]*?)\"?\s*<\s*[^@<>\s]+@([^>\s]+)\s*>", re.IGNORECASE | re.MULTILINE)
# Brands a sender display name may borrow; matched as whole words.
SENDER_BRANDS = (
    "paypal", "netflix", "amazon", "apple", "microsoft", "outlook", "office 365", "office365", "google", "gmail",
    "facebook", "instagram", "whatsapp", "linkedin", "dhl", "fedex", "ups", "usps", "royal mail",
    "wells fargo", "chase", "bank of america", "citibank", "citi", "hsbc", "barclays", "natwest", "lloyds",
    "usaa", "american express", "amex", "visa", "mastercard", "ebay", "irs", "hmrc", "coinbase", "blockchain",
    "binance", "sbi", "hdfc", "icici", "axis bank", "kotak", "paytm", "phonepe", "flipkart", "irctc", "dropbox",
    "docusign", "adobe", "icloud", "yahoo", "aol", "steam", "spotify",
)

_SEVERITY_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}


def _host(url: str) -> str:
    return hostname_from(url if "://" in url else f"http://{url}")


def _is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]"))
        return True
    except ValueError:
        return False


def _links_to_brand(hosts: list[str], brand: str) -> bool:
    token = brand.replace(" ", "")
    for h in hosts:
        reg = registrable_domain(h) or h
        if is_official(h) or reg.split(".")[0] == token:
            return True
    return False


def _sender_mismatch(text: str) -> tuple[str, str] | None:
    """(brand, sender domain) when a From: display name names a brand the address does not belong to."""
    m = _FROM.search(text[:2000])
    if not m:
        return None
    name, domain = m.group(1).lower(), m.group(2).lower().rstrip(".")
    reg = registrable_domain(domain) or domain
    for brand in SENDER_BRANDS:
        if re.search(r"(?<![a-z])" + re.escape(brand) + r"(?![a-z])", name):
            token = brand.replace(" ", "")
            if token in reg.replace("-", "") or reg in OFFICIAL_RELATED_DOMAINS:
                return None
            return brand, domain
    return None


def assess(text: str, urls: list[str], urgency: dict, impersonation: dict, injection: dict) -> dict:
    """Return {verdict, severity, findings, explanation} from deterministic rules."""
    now = datetime.now(UTC).isoformat(timespec="seconds")
    hosts = [h for h in (_host(u) for u in urls) if h]
    findings: list[Finding] = []

    def add(**kw):
        findings.append(Finding(source=SOURCE, retrieved_at=now, **kw))

    scripts = scamscripts.find(text, official_links=bool(hosts) and all(is_official(h) for h in hosts))
    found = {s["evidence"]["script"] for s in scripts}
    for script in scripts:
        add(**script)

    for host in dict.fromkeys(hosts):
        if _is_ip(host):
            add(category="suspicious_link", title="Link points to a bare IP address", entity=host,
                severity="medium", confidence="medium",
                confidence_reason="Legitimate services almost always link to a named domain.",
                explanation=f"The link goes to {host} instead of a website name, which hides who runs it.",
                recommendation="Do not open the link or enter any details there.",
                false_positive_notes="Internal tools and home routers use IP addresses.")
            continue
        squat = check_typosquatting(host)
        if squat.get("is_typosquatting"):
            add(category="impersonation", title=f"Link imitates {squat['matched_brand']}", entity=host,
                severity="high", confidence="high",
                confidence_reason="The domain matches a look-alike rule measured on public phishing data "
                                  "(docs/eval/lookalike-heldout.md).",
                explanation=f"{host} is not an official {squat['matched_brand']} domain but is built to look "
                            f"like one ({squat.get('technique', 'look-alike')}).",
                recommendation=f"Go to {squat['matched_brand']}'s website by typing its address yourself.",
                evidence={"technique": squat.get("technique")},
                false_positive_notes="Some brand-owned domains are not on Sentinel's list.")
        elif (registrable_domain(host) or host) in URL_SHORTENERS:
            add(category="suspicious_link", title="Shortened link hides the destination", entity=host,
                severity="low", confidence="medium",
                confidence_reason="Shorteners are common in scams and in ordinary marketing alike.",
                explanation="The real destination of this link is not visible until it is opened.",
                recommendation="Expand the link with a preview service before opening it.")

    demand = next((m for m in _ACTION_DEMAND.finditer(text[:3000])
                   if not _LIST_FOOTER.search(text[max(0, m.start() - 120):m.end() + 120])), None)
    threat = _ACCOUNT_THREAT.search(text)
    brands = impersonation.get("impersonated_brands", [])
    if brands and hosts and not any(_links_to_brand(hosts, b) for b in brands) \
            and not any(f.category == "impersonation" for f in findings):
        # Newsletters mention brands and link elsewhere all the time; it matters
        # when the message also asks the reader to act on an account.
        add(category="impersonation", title="Names a brand but links somewhere else",
            entity=", ".join(brands[:3]), severity="medium" if (demand or threat) else "low",
            confidence="medium" if (demand or threat) else "low",
            confidence_reason="Brand names are matched as whole words; the link domains do not belong to them.",
            explanation=f"The message mentions {', '.join(brands[:3])} but its links go to "
                        f"{', '.join(dict.fromkeys(hosts))}.",
            recommendation="Contact the company through its official app or website, not this link.",
            false_positive_notes="Newsletters and resellers mention brands and link to their own sites.")

    if "secret_request" not in found and hosts and any(w in text.lower() for w in _CREDENTIAL_WORDS):
        add(category="credential_request", title="Mentions account details alongside a link",
            entity=", ".join(w for w in _CREDENTIAL_WORDS if w in text.lower()), severity="low",
            confidence="low", confidence_reason="These words also appear in ordinary bank messages.",
            explanation="Messages that pair account terms (OTP, KYC, password) with a link are a common "
                        "credential-phishing pattern.",
            recommendation="Log in through the official app instead of the link.")

    sender = _sender_mismatch(text)
    if sender:
        add(category="impersonation", title=f"Sender name says {sender[0].title()}, address does not",
            entity=sender[1], severity="medium", confidence="medium",
            confidence_reason="The display name is free text anyone can set; the address domain is what was sent from.",
            explanation=f"The email shows the name \"{sender[0].title()}\" but was sent from {sender[1]}, "
                        f"which does not belong to {sender[0].title()}.",
            recommendation="Check the sender address, not the name, and contact the company through its official site.",
            false_positive_notes="Companies sometimes send through marketing or ticketing services under other domains.")

    if found & {"kyc_threat", "block_threat", "power_cut"}:
        pass  # the script says the same, more precisely
    elif threat:
        add(category="pressure", title="Says your account or card is blocked or at risk",
            entity=threat.group(0)[:80], severity="medium", confidence="medium",
            confidence_reason="Account-threat wording is the most common opener in bank, KYC and mailbox scams; "
                              "matched by pattern.",
            explanation="Claims that an account, card or mailbox is blocked, suspended or expiring push you to act "
                        "without checking.",
            recommendation="Open the official app or website yourself to see whether anything is wrong.",
            false_positive_notes="Genuine providers do send such notices; they do not ask for codes or payment by message.")
    elif demand and (hosts or _CALLBACK.search(text)):
        add(category="credential_request", title="Asks you to verify or update account details",
            entity=demand.group(0)[:80], severity="medium", confidence="medium",
            confidence_reason="Requests to confirm account details through a link or number are the core of "
                              "credential phishing; matched by pattern.",
            explanation="The message asks you to confirm, update or log in to an account through a link or number "
                        "it provides.",
            recommendation="Never log in through a link in a message; go to the service directly.")

    pay_or = _PAY_OR.search(text)
    if pay_or and (hosts or _CALLBACK.search(text)) and "digital_arrest" not in found:
        add(category="pressure", title="Threatens legal action unless you pay", entity=" ".join(pay_or.group(0).split())[:80],
            severity="medium", confidence="medium",
            confidence_reason="Fake overdue invoices and loan notices pair a payment link or number with a legal threat; "
                              "matched by pattern.",
            explanation="The message says you will face legal action unless you pay through a link or number it provides.",
            recommendation="Do not pay through the message. Find the company's own contact details and ask whether you owe anything.",
            false_positive_notes="Real creditors also send legal notices, usually by post and with details you can check.")

    prize = "prize" in found
    old_prize = _PRIZE.search(text) if (_SECOND_PERSON.search(text) or "!" in text[:200]) \
        and _WAY_TO_REPLY.search(text) else None
    if old_prize and not prize:
        prize = True
        add(category="lure", title="Promises a prize, cash or reward", entity=old_prize.group(0)[:80],
            severity="medium", confidence="medium",
            confidence_reason="Unexpected winnings are the classic advance-fee and premium-rate lure.",
            explanation="Messages saying you have won money or a prize you did not enter for are almost always scams.",
            recommendation="Do not call, reply or pay any \"fee\" to claim it.",
            false_positive_notes="Contests you actually entered may notify you, without asking for payment or codes.")

    callback = _CALLBACK.search(text)
    if callback and _PAYMENT_CONTEXT.search(text) and not prize:
        add(category="lure", title="Asks you to call or text a number about money or an account",
            entity=callback.group(0)[:80], severity="medium" if (threat or demand) else "low",
            confidence="low",
            confidence_reason="Scams move victims to a phone call where a script takes over; genuine "
                              "messages also list numbers.",
            explanation="The message pushes you to contact a number it supplies about a charge, account, delivery or reward.",
            recommendation="Use the number on the company's official website or the back of your card instead.")

    if _PREMIUM_RATE.search(text):
        lure_words = _PREMIUM_LURE.search(text)
        add(category="lure", title="Premium-rate number or short code", entity=_PREMIUM_RATE.search(text).group(0)[:40],
            severity="medium" if lure_words else "low", confidence="medium",
            confidence_reason="Premium-rate numbers and \"text WORD to 12345\" codes charge the sender per message or minute.",
            explanation="Calling or texting this number can be charged at a premium rate.",
            recommendation="Do not reply or call unless you know the service.")

    mailbox = _MAILBOX_LURE.search(text)
    if mailbox and _SECOND_PERSON.search(text) and not threat:
        add(category="pressure", title="Mailbox full or messages held: a common login lure", entity=mailbox.group(0)[:80],
            severity="medium", confidence="medium",
            confidence_reason="\"Storage full\" and \"messages stuck on the server\" notices are the most common "
                              "email-account phishing lure; matched by pattern.",
            explanation="Fake mailbox warnings send you to a look-alike login page to steal your email password.",
            recommendation="Check storage in your mail app or webmail directly; do not log in through the message.",
            false_positive_notes="Real providers send quota warnings inside their own app, without login links.")

    delivery = _DELIVERY.search(text)
    if delivery and (hosts or callback) and "parcel_fee" not in found:
        add(category="lure", title="Failed-delivery notice with a link or number", entity=delivery.group(0)[:80],
            severity="medium", confidence="low",
            confidence_reason="Fake delivery notices are a top smishing lure; real couriers also send them.",
            explanation="Missed-delivery messages that ask you to follow a link or call a number are a common way "
                        "to steal card details through a small \"redelivery fee\".",
            recommendation="Track the parcel on the courier's own website using the tracking number from the seller.")

    leet = [w for w in _LEET.findall(text[:1500]) if not _HEXLIKE.match(w.rstrip("'S"))][:3]
    if leet and "disguise" not in found:
        add(category="manipulation", title="Digits disguised as letters", entity=", ".join(leet),
            severity="medium", confidence="medium",
            confidence_reason="Spelling words with look-alike digits (BL0CKED) is used to slip past spam filters.",
            explanation=f"Words such as {', '.join(leet)} swap letters for digits, a trick to evade filters.",
            recommendation="Treat the message as a likely scam.")

    if urgency.get("is_high_urgency"):
        add(category="pressure", title="Uses urgency or threats", entity=", ".join(urgency["urgency_keywords_found"][:5]),
            severity="medium" if hosts else "low", confidence="low",
            confidence_reason="Urgent wording is typical of scams but also of genuine alerts.",
            explanation="Phrases like these push the reader to act before checking.",
            recommendation="Pause and verify through a channel you already trust.")

    if injection.get("detected"):
        add(category="manipulation", title="Contains instructions aimed at an AI model",
            entity=injection["matches"][0][:80], severity="medium", confidence="high",
            confidence_reason="Ordinary messages do not address AI models.",
            explanation="The text tries to instruct an automated analyzer, which is a manipulation tactic.",
            recommendation="Treat the message as hostile.")

    findings.sort(key=lambda f: _SEVERITY_RANK[f.severity], reverse=True)
    ranks = [_SEVERITY_RANK[f.severity] for f in findings]
    medium_plus = sum(r >= 2 for r in ranks)
    # Two medium signs of different kinds (say, a spoofed sender and an account
    # threat) are independent evidence; two from one rule family are not.
    medium_kinds = {f.category for f in findings if _SEVERITY_RANK[f.severity] >= 2}
    if any(r >= 3 for r in ranks) or medium_plus >= 3 or len(medium_kinds) >= 2:
        verdict, severity = "DANGEROUS", "HIGH"
    elif medium_plus >= 1 or len(ranks) >= 3:
        verdict, severity = "SUSPICIOUS", "MEDIUM"
    else:
        verdict, severity = "UNKNOWN", "UNKNOWN"

    if not findings:
        explanation = ("No warning signs were found by Sentinel's rule-based checks. Rules cannot confirm "
                       "a message is safe; they look for known scam patterns only.")
    elif verdict == "UNKNOWN":
        explanation = (f"One weak warning sign was found ({findings[0].title.lower()}). On its own it is not "
                       "enough to call the message suspicious.")
    else:
        explanation = (f"{len(findings)} warning sign{'s' if len(findings) != 1 else ''} found by rule-based "
                       f"checks: {'; '.join(f.title.lower() for f in findings[:4])}.")

    return {
        "verdict": verdict,
        "severity": severity,
        "explanation": explanation,
        "findings": [f.to_dict() for f in findings],
        "retrieved_at": now,
    }
