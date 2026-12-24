"""Facts about scams in India that the Copilot may state, each read in an
official source on CHECKED. The free AI models get these wrong from memory: they
named a "6-digit short code" for bank SMS and invented a 24 to 48 hour refund limit.
"""
import re
from datetime import datetime, timedelta, timezone

CHECKED = "2026-12-24"

_PIB = "https://www.pib.gov.in/PressReleasePage.aspx?PRID="
_RBI = "https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id="

# (topic, fact, sources)
FACTS = [
    ("Bank SMS",
     "A genuine bank SMS shows a short sender name made of letters, such as HDFCBK, never an ordinary 10-digit mobile number. "
     "Names differ by bank, and the bank lists its own on its website. The network may add an ending: -S service, -T transaction, -P promotion, -G government. "
     "A right-looking name is a good sign but not proof.",
     ["https://trai.gov.in/sites/default/files/2025-02/PR_No.11of2025.pdf",
      "https://application.axis.bank.in/webforms/axis-support/Blogs/identify_genuine.aspx",
      "https://www.icici.bank.in/personal-banking/ways-to-bank/mobile-banking/safety-tips-for-imobile",
      "https://www.hdfc.bank.in/security"]),
    ("Bank calls",
     "Service and transaction calls from banks, insurers and other regulated finance companies must come from numbers starting with 1600 (commercial banks since 1 January 2026). "
     "Promotional calls use numbers starting with 140. A bank call from an ordinary mobile number is a warning sign. "
     "Even on a 1600 call, never share an OTP, PIN, password or CVV.",
     ["https://trai.gov.in/sites/default/files/2025-11/PR_No.135of2025.pdf",
      "https://www.trai.gov.in/sites/default/files/2025-12/PR_No.151of2025.pdf",
      "https://trai.gov.in/sites/default/files/2025-02/PR_No.11of2025.pdf"]),
    ("Bank websites",
     "RBI told all banks to move their websites to addresses ending in .bank.in by 31 October 2025, for example hdfc.bank.in. "
     "A bank link with another ending is a warning sign.",
     [_RBI + "12837"]),
    ("UPI and QR codes",
     "Receiving money never needs a QR scan, a UPI PIN or a password. Scanning a code or entering the PIN sends money out.",
     ["https://www.rbi.org.in/commonperson/Upload/english/Content/PDFs/English%20BEAWARE.pdf"]),
    ("Screen sharing",
     "Fraudsters ask people to install a screen-sharing or remote-access app and then watch their banking details.",
     ["https://www.rbi.org.in/commonperson/Upload/english/Content/PDFs/English%20BEAWARE.pdf"]),
    ("Digital arrest",
     "Digital arrest does not exist in Indian law; the CBI says so itself. Fraudsters pose as police, CBI, customs, RBI or TRAI on video calls, sometimes in uniform. "
     "Hang up, pay nothing and report it to 1930 or cybercrime.gov.in. A notice in the CBI's name can be checked with ABHAY on cbi.gov.in.",
     [_PIB + "2261539", _PIB + "2020570"]),
    ("Threats to cut off a phone number",
     "TRAI never contacts customers about disconnecting a number and never asks for Aadhaar, bank details or an OTP.",
     [_PIB + "2153153"]),
    ("Money already lost",
     "Report at once to the bank and to 1930 or cybercrime.gov.in; every hour of delay raises the risk of losing it.",
     [_RBI + "13543", _PIB + "2290377"]),
    ("Refunds, transactions before 1 January 2027",
     "RBI rule: no loss for the customer if the bank was at fault, or if neither was at fault and the bank is told within 3 working days of its alert. "
     "At 4 to 7 working days the loss is capped; later the bank's policy decides. "
     "If the customer shared the PIN, OTP or password, they bear the loss until they report it, and the bank bears any loss after that.",
     [_RBI + "11040"]),
    ("Refunds, transactions from 1 January 2027",
     "RBI rule: no loss for the customer if the bank was at fault, or if neither was at fault and the bank is told within 5 calendar days. "
     "A person who was tricked and lost up to Rs 50,000 can get 85% of the net loss, at most Rs 25,000, once in a lifetime, "
     "if they reported it within 5 calendar days to the bank and to 1930 or cybercrime.gov.in. Reported later, there is no such compensation.",
     [_RBI + "13543"]),
    ("Failed payments, not fraud",
     "RBI rule: if an ATM took the money from the account but gave no cash, the bank must return it within 5 days of the transaction. "
     "If a UPI transfer to a person left the account but never arrived, it must come back within 1 day; a UPI payment to a shop within 5 days. "
     "After that the bank owes Rs 100 for each day of delay, without a claim. If it does not pay, complain to the bank, then to the RBI Ombudsman at cms.rbi.org.in.",
     [_RBI + "11693", "https://www.rbi.org.in/commonperson/Upload/english/Content/PDFs/English%20BEAWARE.pdf"]),
    ("Immediate danger",
     "The emergency number for police, fire and ambulance in all of India is 112.",
     [_PIB + "2039866"]),
    ("Scam attempts without a loss",
     "Report a suspicious call, SMS or WhatsApp message with Chakshu on sancharsaathi.gov.in. Report spam calls and SMS to 1909 within 7 days.",
     ["https://www.sancharsaathi.gov.in/", _PIB + "2223950"]),
]


def facts_prompt(now: datetime | None = None) -> str:
    """The facts as instructions for the model, with today's date in India."""
    today = (now or datetime.now(timezone.utc)).astimezone(timezone(timedelta(hours=5, minutes=30)))
    lines = "\n".join(f"- {topic}: {fact}" for topic, fact, _ in FACTS)
    return (
        f"CHECKED FACTS for India, read in official sources on {CHECKED}. Today is {today.day} {today:%B %Y}.\n{lines}\n\n"
        "How to use them:\n"
        "- Where a fact fits the question, use it and never contradict it. Leave out facts that do not fit.\n"
        "- Never state a time limit, amount, phone number, sender name format or rule for India that is not in the facts. "
        "Say you are not sure and name the official place to ask, such as the bank.\n"
        "- When money is lost or a code was shared, the first sentence is to call the bank and 1930 now. Only then give the refund rule, in at most two sentences.\n"
        "- If a message holds a link said to be a bank's and it does not end in .bank.in, say that this is a warning sign.\n"
        "- Do not assume anything the person did not say, such as that they already reported it.\n"
        "- Never promise that money will come back. Say what the rule depends on, and use the refund rule for the date of the transaction.\n"
        "- Advice must work on a phone: never say to hover over a link. Say to leave the link alone, open the bank's own app, "
        "call the number printed on the card, or paste the message into Sentinel's Threat Scanner."
    )


# The instructions alone do not stop a small model: on the live site it still
# answered "3 to 5 business days" for a refund. So the server removes figures that
# are neither in the facts nor in the conversation.
LEFT_OUT = ("Sentinel left out a figure here because it has no checked source for it. "
            "Ask the bank, company or authority on its official website or app.")

_WORDS = {w: str(n) for n, w in enumerate("one two three four five six seven eight nine ten".split(), 1)}
_WORDS |= {"twelve": "12", "fourteen": "14", "fifteen": "15", "thirty": "30", "twenty-four": "24", "forty-eight": "48"}
_NUM = rf"(?:\d[\d,]*(?:\.\d+)?|{'|'.join(sorted(_WORDS, key=len, reverse=True))})"
_TIME = re.compile(rf"\b({_NUM})(?:\s*(?:to|or|and|-|\u2013|\u2011)\s*({_NUM}))?[\s-]*(?:full\s+)?(working|business|banking|calendar)?\s*(hour|day|week|month)s?\b(?!\s+a\s+(?:day|week))", re.IGNORECASE)
_MONEY = re.compile(r"(?:\brs\.?|\u20b9|\binr)\s*(\d[\d,]*)|\b(\d[\d,]*)\s*(?:rupees|rs\b)", re.IGNORECASE)
_PERCENT = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:%|per ?cent\b)", re.IGNORECASE)
_PHONE = re.compile(r"(?<![\w.@/-])\+?\d(?:[\s-]?\d){6,}(?![\w/-])|(?:\b(?:call|dial|helpline|text|sms)\b\D{0,20})\d{3,6}\b(?!\s*(?:%|rupees|hour|day|week|month))", re.IGNORECASE)


def _number(text: str) -> str:
    return _WORDS.get(text.lower(), text.replace(",", ""))


def _figures(text: str) -> set[tuple]:
    """The time limits, amounts, percentages and phone numbers in a text."""
    found = set()
    for low, high, kind, unit in _TIME.findall(text):
        kind = {"business": "working", "banking": "working"}.get(kind.lower(), kind.lower())
        found |= {("time", _number(n), kind, unit.lower()) for n in (low, high) if n}
    found |= {("money", _number(a or b)) for a, b in _MONEY.findall(text)}
    found |= {("percent", n) for n in _PERCENT.findall(text) if n != "100"}
    for match in _PHONE.finditer(text):
        digits = re.sub(r"\D", "", match.group())
        found.add(("phone", digits))
    return found


def remove_unchecked(answer: str, conversation: str) -> str:
    """The answer without sentences that state a figure found neither in the facts nor in the conversation."""
    source = "\n".join(fact for _, fact, _ in FACTS) + "\n" + conversation
    known = _figures(source)
    known |= {(*f[:2], "", f[3]) for f in known if f[0] == "time"}  # "5 days" may stand for "5 calendar days"
    amounts = [float(f[1]) for f in known if f[0] == "money"]
    shares = [float(f[1]) for f in known if f[0] == "percent"]
    known |= {("money", f"{a * s / 100:.0f}") for a in amounts for s in shares}  # 85% of the loss they named
    numbers = set(re.findall(r"\d+", re.sub(r"(?<=\d)[\s-](?=\d)", "", source)))

    def checked(sentence: str) -> bool:
        return all(f in known or (f[0] == "phone" and f[1] in numbers) for f in _figures(sentence))

    lines, left_out, step = [], False, 0
    for line in answer.split("\n"):
        sentences = re.split(r"(?<=[.!?])(?<!\bRs\.)(?<!\d\.)\s+", line)
        kept = [s for s in sentences if checked(s)]
        left_out |= len(kept) < len(sentences)
        text = " ".join(kept)
        if line.strip() and not re.sub(r"^\s*(\d+[.)]|-)?\s*", "", text):
            continue
        numbered = re.match(r"\s*\d+[.)]\s+", text)
        if numbered:  # close the gap that a removed step leaves
            step += 1
            text = f"{step}. {text[numbered.end():]}"
        elif text.strip():
            step = 0
        lines.append(text)
    if not left_out:
        return answer
    return "\n".join(lines).strip() + f"\n\n{LEFT_OUT}" if any(x.strip() for x in lines) else LEFT_OUT
