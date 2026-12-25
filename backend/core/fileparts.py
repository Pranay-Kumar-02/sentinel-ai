"""
What a file can do, besides what it says.

The words and links of a file are judged elsewhere. This module looks at its
parts: macros, actions that start a program, hidden attachments, a template
fetched from the internet, a link whose text shows another address. Each one
becomes a finding (core/findings.py) with its evidence and its limits.

Nothing in the file is run or opened and no address in it is contacted. This
is not a virus scan: an exploit in a font or a picture is not recognised.
"""
from __future__ import annotations

import io
import logging
import re
import zipfile
from pathlib import PurePath
from urllib.parse import parse_qs, unquote, urlparse

from lxml import etree

from core.domain import hostname_from, is_official, registrable_domain
from core.findings import Finding
from core.urls import extract_urls

SOURCE = "Sentinel file analysis"
log = logging.getLogger("sentinel")

# Bounds for hostile files. What lies beyond them is reported as not checked.
MAX_OBJECTS = 20_000
MAX_LINK_PAGES = 50
MAX_XML = 20 * 1024 * 1024
MAX_PARTS = 300

PROGRAMS = frozenset(
    "exe scr com pif bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta msi msp msix appx jar lnk cpl reg scf chm "
    "dll gadget inf apk xapk dmg pkg app sh command desktop appref-ms library-ms search-ms settingcontent-ms".split())
DISK_IMAGES = frozenset("iso img vhd vhdx udf".split())
MACRO_FILES = frozenset("docm dotm xlsm xlsb xltm xlam pptm potm ppam ppsm sldm".split())
WEB_PAGES = frozenset("html htm shtml xhtml svg mht mhtml".split())
ARCHIVES = frozenset("zip rar 7z gz tar cab ace arj xz bz2 zst".split())

_KINDS = {
    "picture": frozenset("png jpg jpeg jfif webp bmp gif heic heif avif tif tiff".split()),
    "PDF": frozenset({"pdf"}),
    "Word file": frozenset("docx docm dotx dotm doc".split()),
}
_KIND_OF = {"png": "picture", "jpeg": "picture", "webp": "picture", "bmp": "picture", "pdf": "PDF", "docx": "Word file"}
_BIDI = re.compile("[\u202a-\u202e\u2066-\u2069]")


def clean_name(name: str) -> str:
    """The name without the invisible characters that make it read backwards."""
    return _BIDI.sub("", name or "")


def extension(name: str) -> str:
    # Windows drops dots and spaces at the end, so "a.exe. " still runs.
    return PurePath(clean_name(name).rstrip(". ")).suffix.lower().lstrip(".")


def _short(value: str, limit: int = 200) -> str:
    value = re.sub(r"\s+", " ", value).strip()
    return value if len(value) <= limit else value[: limit - 1] + "…"


def _part(items: list[str], **kw) -> dict:
    """One finding for all the places of one kind; the first one names it."""
    items = list(dict.fromkeys(_short(i) for i in items if i))
    kw.setdefault("entity", items[0] if items else "")
    return {"source": SOURCE, "evidence": {"items": items[:20], "count": len(items)}, **kw}


# ── A link that shows one address and opens another ─────────────────────────
def _unwrap(url: str) -> str:
    """The real target of a link that a mail filter or a big site rewrote."""
    parsed = urlparse(url)
    host, query = (parsed.hostname or "").lower(), parse_qs(parsed.query)
    if host.endswith("safelinks.protection.outlook.com"):
        return query.get("url", [url])[0]
    if host in ("www.google.com", "google.com") and parsed.path == "/url":
        return (query.get("q") or query.get("url") or [url])[0]
    if host in ("l.facebook.com", "l.instagram.com"):
        return query.get("u", [url])[0]
    if host.startswith("urldefense."):
        inner = re.search(r"/v3/__(.+?)__;", url)
        return unquote(inner.group(1)) if inner else url
    return url


def shows_other_address(shown: str, target: str) -> tuple[str, str] | None:
    """(shown host, real host) when the text of a link is an address of another owner."""
    shown = (shown or "").strip()
    if not shown or len(shown) > 300 or extract_urls(shown) != [shown.rstrip(".,;:!?")]:
        return None  # words, not an address
    try:
        target = _unwrap(target.strip())
        if not re.match(r"https?://", target, re.IGNORECASE):
            return None
        a, b = hostname_from(shown), hostname_from(target)
    except ValueError:  # an address Python cannot split
        return None
    # "https://forums." is the first line of a longer address, not a site of its own.
    if not b or not registrable_domain(a) or registrable_domain(a) == registrable_domain(b) or (is_official(a) and is_official(b)):
        return None
    if b.startswith(a) and b[len(a)].isalnum():
        return None  # an address cut off at the end of a line: "example.co" of "example.com"
    return a, b


def misleading_link(pairs: list[tuple[str, str]], where: str) -> list[dict]:
    """`pairs`: (text of the link, address it opens)."""
    found = {}
    for shown, target in pairs:
        hosts = shows_other_address(shown, target)
        if hosts:
            found.setdefault(hosts, (shown.strip(), target))
    if not found:
        return []
    brand = [h for h in found if is_official(h[0])]
    (a, b) = brand[0] if brand else next(iter(found))
    return [_part(
        [f"{shown} opens {target}" for shown, target in found.values()],
        entity=found[(a, b)][0], category="link",
        title="A link shows one address and opens another",
        severity="high" if brand else "medium", confidence="medium",
        confidence_reason=f"the text of the link is on {a}, the link itself goes to {b}",
        explanation=f"The {where} shows {a}, but clicking it opens {b}.",
        recommendation="Do not use the link. Type the address you know into the browser yourself.",
        false_positive_notes="Newsletters send clicks through a counting service first, and some companies own several domains.",
        limitations="Only links whose text is itself an address can be compared.",
    )]


# ── Names of attached files ─────────────────────────────────────────────────
def risky_names(names: list[str], where: str) -> list[dict]:
    """Findings for files that are dangerous to open, judged by their names. `where`: "email" or "PDF"."""
    by_kind: dict[str, list[str]] = {}
    for name in names:
        ext = extension(name)
        for kind, endings in (("program", PROGRAMS), ("disk", DISK_IMAGES), ("macro", MACRO_FILES),
                              ("page", WEB_PAGES), ("archive", ARCHIVES)):
            if ext in endings:
                by_kind.setdefault(kind, []).append(clean_name(name))
    note = "Judged by the name only; the attached file itself was not opened."
    reason = f"the ending of the file's name in the {where}"
    out = []
    if "program" in by_kind:
        items = by_kind["program"]
        double = any(len(PurePath(n).suffixes) > 1 and extension(PurePath(n).stem) in {"pdf", "doc", "docx", "xls", "xlsx", "jpg", "png", "txt"} for n in items)
        out.append(_part(items, category="attachment",
            title=f"A program is attached to this {where}", severity="high", confidence="high",
            confidence_reason=reason + (", which pretends to be a document" if double else ""),
            explanation="This attachment runs as soon as it is opened. " + (
                "Its name carries a second ending so that it looks like a document." if double else
                f"Programs are almost never sent inside an honest {where}."),
            recommendation="Do not open the attachment. If you already did, disconnect the device and have it checked.",
            false_positive_notes="Developers sometimes send scripts to each other.", limitations=note))
    if "disk" in by_kind:
        out.append(_part(by_kind["disk"], category="attachment",
            title=f"A disk image is attached to this {where}", severity="high", confidence="medium", confidence_reason=reason,
            explanation="A disk image opens like a USB drive. Attackers use it because files inside can lose Windows' "
                        "“came from the internet” mark.",
            recommendation="Do not open the attachment unless you asked for it.",
            false_positive_notes="Software makers hand out disk images, though rarely this way.", limitations=note))
    if "macro" in by_kind:
        out.append(_part(by_kind["macro"], category="attachment",
            title=f"An Office file with macros is attached to this {where}", severity="medium", confidence="medium",
            confidence_reason=reason, explanation="Files of this kind can carry small programs that run once you allow them.",
            recommendation="Do not press “Enable content”. Ask the sender through another channel first.",
            false_positive_notes="Some offices use macro files every day.", limitations=note))
    if "page" in by_kind:
        out.append(_part(by_kind["page"], category="attachment",
            title=f"A web page is attached to this {where}", severity="medium", confidence="medium", confidence_reason=reason,
            explanation="An attached web page opens in the browser with no address to check. It is a common way to show a fake sign-in page.",
            recommendation="Do not type a password into a page that came as an attachment.",
            false_positive_notes="Some banks and hospitals send protected messages as a web page.", limitations=note))
    if "archive" in by_kind:
        out.append(_part(by_kind["archive"], category="attachment",
            title=f"A packed file is attached to this {where}", severity="low", confidence="high", confidence_reason=reason,
            explanation="What is inside a packed file cannot be seen from outside. Attackers use this to get past filters.",
            recommendation="Look at the names inside before you open anything from it.",
            false_positive_notes="Packed files are used honestly all the time.", limitations=note))
    return out


# ── The file's own name, and codes in pictures ──────────────────────────────
def _name_findings(name: str, kind: str) -> list[dict]:
    out = []
    if _BIDI.search(name or ""):
        out.append(_part([clean_name(name)], category="disguise", title="The file name hides its real ending",
            severity="high", confidence="high", confidence_reason="the name contains an invisible character that reverses part of it",
            explanation="An invisible character makes the name read backwards, so that a program can look like a document.",
            recommendation="Do not open the file.",
            false_positive_notes="Names in Arabic or Hebrew can contain such characters for honest reasons."))
    claimed = next((k for k, endings in _KINDS.items() if extension(name) in endings), None)
    if claimed and claimed != _KIND_OF[kind]:
        out.append(_part([clean_name(name)], category="disguise", title=f"The name says {claimed}, but it is a {_KIND_OF[kind]}",
            severity="low", confidence="high", confidence_reason="the first bytes of the file show its real type",
            explanation="The ending of the name and the content do not match. The content decided what was checked.",
            recommendation="Ask the sender why the name is wrong.",
            false_positive_notes="People rename a photo to .pdf to get it past an upload form."))
    return out


_PROMISED = re.compile(r"\b(?:refunds?|cash ?back|prizes?|rewards?|lottery|jackpot|winnings?|you (?:have )?won|(?:receive|claim|get) (?:your |rs\.? ?|₹ ?|inr ?)?(?:money|payment|amount|\d+))\b"
                       r"|(?:रिफंड|कैशबैक|इनाम|लॉटरी)", re.IGNORECASE)


def only_payments(values: list[str]) -> bool:
    """True when a picture holds payment codes and nothing else that could be judged."""
    return bool(values) and all(v.lower().startswith("upi://pay") for v in values)


def code_findings(values: list[str]) -> list[dict]:
    """Findings for what a QR code does when it is scanned."""
    payments = [v for v in values if v.lower().startswith("upi://")]
    if not payments:
        return []
    queries = [{k.lower(): v[0] for k, v in parse_qs(urlparse(p).query).items()} for p in payments]
    query = queries[0]
    amount = f" of ₹{_short(query['am'], 20)}" if query.get("am") else ""
    # Only the note counts: a shop may well be called "Lucky Prize Store".
    notes = [q["tn"] for q in queries if _PROMISED.search(q.get("tn", ""))]
    out = [_part(notes, category="payment", title="The payment note promises you money, but the code takes it",
        severity="medium", confidence="high", confidence_reason="the note speaks of a refund, prize or money to receive, and the code starts a payment",
        explanation="Scammers send such codes and say that scanning them brings you a refund or a prize. Scanning can only send money.",
        recommendation="Do not scan it and do not enter your PIN.",
        limitations="Only the note stored in the code was read.",
        false_positive_notes="Someone paying back a refund to a customer could write the same note.")] if notes else []
    return out + [_part([query.get("pa") or payments[0]], category="payment", title="This code makes you pay, it does not pay you",
        severity="low", confidence="high", confidence_reason="the code holds a UPI payment address",
        explanation=f"Scanning it starts a payment{amount} to {_short(query.get('pa') or 'an unnamed account', 80)}"
                    + (f", shown as “{_short(query['pn'], 60)}”" if query.get("pn") else "") + ".",
        recommendation="Pay only if you want to send money to this account. You never scan a code or enter a PIN to receive money.",
        limitations="The name in the code is chosen by whoever made it. Only the code was read, not the words around it in the picture.",
        false_positive_notes="Shops use exactly such codes at the counter.")]


# ── PDF ─────────────────────────────────────────────────────────────────────
_PDF_STRING = r"(\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]*>)"
_PDF_FILE = re.compile(r"/U?F\s?" + _PDF_STRING)
_PDF_CMD = re.compile(r"/P\s?" + _PDF_STRING)
_PDF_JS = re.compile(r"/JS\s?" + _PDF_STRING)
_ACTION = re.compile(r"/S\s?/(Launch|JavaScript|SubmitForm|ImportData|GoToR|GoToE)\b")
_ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f"}


def _pdf_text(token: str) -> str:
    if token.startswith("<"):
        digits = re.sub(r"\s", "", token[1:-1])
        raw = bytes.fromhex(digits + "0" * (len(digits) % 2))
    else:
        raw = re.sub(r"\\([0-7]{1,3}|.)", lambda m: chr(int(m[1], 8) & 255) if m[1][0] in "01234567" else _ESCAPES.get(m[1], m[1]),
                     token[1:-1], flags=re.DOTALL).encode("latin-1", "replace")
    return raw.decode("utf-16", "replace") if raw[:2] in (b"\xfe\xff", b"\xff\xfe") else raw.decode("latin-1")


def _files_in(obj: str) -> list[str]:
    return [t for t in (_pdf_text(m) for m in _PDF_FILE.findall(obj)) if t]


def _is_share(path: str) -> bool:
    """A path on another computer, such as \\\\server\\share."""
    return bool(re.match(r"(?:file:)?(?:\\\\|//)(?!localhost\b)[^\\/\s]+[\\/]", path, re.IGNORECASE)) or bool(
        re.match(r"file:/{4,}[^/]", path, re.IGNORECASE))


_SHARE = {
    "category": "active_content", "title": "The file contacts another computer when it is opened", "severity": "high", "confidence": "medium",
    "confidence_reason": "the file points to a network share outside this device",
    "explanation": "Opening a file on a network share makes Windows send your sign-in proof to that computer, where it can be cracked.",
    "recommendation": "Do not open the file.",
    "false_positive_notes": "Files from an office network can point to a server of that office.",
}


def _inspect_pdf(data: bytes) -> dict:
    import fitz  # PyMuPDF

    with fitz.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass:
            return {"locked": True, "findings": [_part([], entity="Password", category="hidden_content",
                title="The PDF is locked with a password", severity="low", confidence="high",
                confidence_reason="the file cannot be read without it",
                explanation="Nothing inside could be checked. Attackers lock files so that security programs cannot look inside.",
                recommendation="Open it only if you expected it and know the sender.",
                false_positive_notes="Banks lock statements with a password too.")]}

        launch, scripts, forms, shares, attached = [], [], [], [], []
        script_count = 0
        total = doc.xref_length()
        for i in range(1, min(total, MAX_OBJECTS)):
            obj = doc.xref_object(i, compressed=True)
            if "/EF" in obj:
                # The same file is named twice (/F and /UF); one of them is enough.
                attached += [names[-1] for part in obj.split("/Filespec") if "/EF" in part and (names := _files_in(part))]
            for m in _ACTION.finditer(obj):
                # The action's own fields stand beside its /S, in either order.
                near = obj[max(0, obj.rfind("<<", 0, m.start())): m.end() + 2000]
                files = _files_in(near)
                if m[1] == "Launch":
                    launch.append(" ".join([*files[:1], *(_pdf_text(p) for p in _PDF_CMD.findall(near)[:1])]) or "a program")
                elif m[1] == "JavaScript":
                    script_count += 1
                    scripts += [_pdf_text(s) for s in _PDF_JS.findall(near)[:1]]
                elif m[1] == "SubmitForm":
                    forms += [f for f in files[:1] if re.match(r"https?://", f, re.IGNORECASE)]
                if any(_is_share(f) for f in files):
                    shares += [f for f in files if _is_share(f)][:1]

        root = doc.pdf_catalog()

        def runs_script(key: str) -> bool:
            kind, value = doc.xref_get_key(root, key)
            if kind == "xref":
                value = doc.xref_object(int(value.split()[0]), compressed=True)
            return kind != "null" and "/JavaScript" in value

        opens_script = runs_script("OpenAction") or runs_script("AA")
        form = doc.xref_get_key(root, "AcroForm")[0] != "null"
        on_open = opens_script or (runs_script("Names") and not form)

        pairs, covered = [], []
        for page in list(doc.pages(0, min(len(doc), MAX_LINK_PAGES))):
            links = [link for link in page.get_links() if link.get("uri")]
            if not links:
                continue
            words = page.get_textpage()
            for link in links[:200]:
                pairs.append((page.get_textbox(link["from"], textpage=words), link["uri"]))
                area = abs((link["from"] & page.rect).get_area())
                if area >= 0.5 * abs(page.rect.get_area()):
                    covered.append(link["uri"])
        attached = list(dict.fromkeys([*attached, *(doc.embfile_info(n).get("ufilename") or n for n in doc.embfile_names()[:100])]))

    out = []
    if launch:
        plain = all(extension(f) == "pdf" for f in launch)
        out.append(_part(launch, category="active_content", title="The PDF can start another program or file",
            severity="high", confidence="medium" if plain else "high",
            confidence_reason="a Launch action in the file" + (", which only opens another PDF" if plain else ""),
            explanation="The file asks the PDF reader to start something on your device. Honest documents almost never need this.",
            recommendation="Do not open the file. If a reader asks to start or allow something, say no.",
            false_positive_notes="Some manuals on a CD open other documents this way."))
    if shares:
        out.append(_part(shares, **_SHARE))
    if script_count:
        out.append(_part(scripts, entity=_short(scripts[0]) if scripts else "JavaScript", category="active_content",
            title="The PDF runs a script when it opens" if on_open else "The PDF contains scripts",
            severity="medium", confidence="medium" if on_open else "low",
            confidence_reason="JavaScript in the file, set to run on opening" if on_open else
                              "JavaScript in the file, as fill-in forms use it",
            explanation="Attackers use scripts in a PDF to break into old readers or to open a page by themselves.",
            recommendation="Open it only in a browser, which keeps such scripts away from your files.",
            false_positive_notes="Fill-in forms use scripts to add up fields and check dates.",
            limitations="The script was not run, and what it does was not judged."))
    if forms:
        out.append(_part(forms, category="active_content", title="The PDF sends what you type to a website",
            severity="medium", confidence="low", confidence_reason="a send action in the file; honest forms have one too",
            explanation=f"A button in the file sends its fields to {_short(hostname_from(forms[0]), 80)}.",
            recommendation="Do not type a password or card number into it.",
            false_positive_notes="Public offices use such forms."))
    out += risky_names(attached, "PDF")
    if attached and not out_has(out, "attachment"):
        out.append(_part(attached, category="attachment", title="Another file is hidden inside this PDF",
            severity="low", confidence="high", confidence_reason="listed among the attachments of the PDF",
            explanation="A PDF can carry other files. Most readers show them only in a side panel.",
            recommendation="Do not open the attached file unless you expected it.",
            false_positive_notes="Electronic invoices carry their data as an attached file.",
            limitations="The attached file itself was not opened."))
    out += misleading_link(pairs, "link in the PDF")
    if covered:
        out.append(_part(covered, category="link", title="A whole page is one big link",
            severity="medium", confidence="low", confidence_reason="a link covers at least half of a page",
            explanation="Wherever you click on that page, a website opens. Scam PDFs show a blurred document or a fake button this way.",
            recommendation="Do not click on the page. Reach the company through its own site or app.",
            false_positive_notes="Flyers and adverts are often one big link."))
    limits = []
    if total > MAX_OBJECTS:
        limits.append(f"Only the first {MAX_OBJECTS:,} of {total:,} parts were looked at.")
    return {"findings": out, "limits": limits}


def out_has(findings: list[dict], category: str) -> bool:
    return any(f["category"] == category for f in findings)


# ── Word ────────────────────────────────────────────────────────────────────
_DDE = re.compile(r"\bDDE(?:AUTO)?\b\s+\S.*", re.IGNORECASE | re.DOTALL)
_FIELD_LINK = re.compile(r"\bHYPERLINK\s+\"(https?://[^\"]+)\"", re.IGNORECASE)
_OLE_NAME = re.compile(rb"[\x20-\x7e]{1,120}\.(?:" + b"|".join(sorted(e.encode() for e in PROGRAMS)) + rb")(?=\x00)", re.IGNORECASE)
_MICROSOFT = ("sharepoint.com", "microsoft.com", "office.com", "office.net")


def _xml(data: bytes):
    parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, huge_tree=False, recover=True)
    return etree.fromstring(data, parser)


def _local(tag) -> str:
    return tag.rpartition("}")[2] if isinstance(tag, str) else ""


def _attr(node, name: str) -> str:
    return next((v for k, v in node.attrib.items() if _local(k) == name), "")


def _inspect_docx(data: bytes) -> dict:
    macros, templates, objects, pictures, shares, fields, programs, packed = [], [], [], [], [], [], [], []
    links, pairs, texts, skipped = [], [], [], 0
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        def read(info) -> bytes | None:
            with zf.open(info) as f:
                body = f.read(MAX_XML + 1)
            return body if len(body) <= MAX_XML else None

        parts = zf.infolist()
        targets: dict[tuple[str, str], str] = {}  # (part, relation id) -> address
        wanted = [i for i in parts if i.filename.lower().endswith(".rels")]
        for info in wanted[:MAX_PARTS]:
            body = read(info)
            root = _xml(body) if body else None
            if root is None:
                skipped += 1
                continue
            owner = info.filename.replace("_rels/", "").removesuffix(".rels")
            for rel in root.iter():
                if _attr(rel, "TargetMode").lower() != "external":
                    continue
                kind, target = _attr(rel, "Type").rpartition("/")[2], unquote(_attr(rel, "Target").strip())
                web = bool(re.match(r"(?:https?|ftp|mhtml|mk|ms-\w+):", target, re.IGNORECASE))
                if kind == "hyperlink":
                    targets[(owner, _attr(rel, "Id"))] = _attr(rel, "Target").strip()
                    if re.match(r"https?://", target, re.IGNORECASE):
                        links.append(_attr(rel, "Target").strip())
                elif _is_share(target):
                    shares.append(target)
                elif not web:
                    continue  # a path on the writer's own computer
                elif kind == "attachedTemplate":
                    templates.append(target)
                elif kind == "image":
                    pictures.append(target)
                else:
                    objects.append(target)
        skipped += max(0, len(wanted) - MAX_PARTS)

        for info in parts[:5000]:
            low = info.filename.lower()
            if low.endswith("vbaproject.bin"):
                macros.append(info.filename)
            elif low.startswith("word/embeddings/"):
                ext = extension(low)
                body = read(info) if ext == "bin" else None
                named = [m.decode("ascii", "replace").rpartition("\\")[2] for m in _OLE_NAME.findall(body or b"")]
                if ext in PROGRAMS or named:
                    programs += named[:3] or [PurePath(info.filename).name]
                elif body and "Ole10Native".encode("utf-16-le") in body:
                    packed.append(PurePath(info.filename).name)
            elif re.fullmatch(r"word/(?:document\d*|header\d*|footer\d*|footnotes|endnotes|comments)\.xml", low):
                body = read(info)
                root = _xml(body) if body else None
                if root is None:
                    skipped += 1
                    continue
                code, words = [], []
                for node in root.iter():
                    name = _local(node.tag)
                    if name == "instrText":
                        code.append(node.text or "")
                    elif name == "fldSimple":
                        code.append(" " + _attr(node, "instr") + " \x00")
                    elif name == "fldChar" and _attr(node, "fldCharType") in ("separate", "end"):
                        code.append("\x00")
                    elif name == "t":
                        words.append(node.text or "")
                    elif name == "p":
                        words.append("\n")
                    elif name == "hyperlink":
                        shown = "".join(t.text or "" for t in node.iter() if _local(t.tag) == "t")
                        pairs.append((shown, targets.get((info.filename, _attr(node, "id")), "")))
                for field in "".join(code).split("\x00"):
                    if m := _DDE.search(field):
                        fields.append(m[0])
                    links += _FIELD_LINK.findall(field)
                if low.startswith("word/document"):
                    texts.append("".join(words).strip())

    out = []
    if macros:
        out.append(_part(macros, category="active_content", title="The Word file contains macros", severity="high", confidence="medium",
            confidence_reason="a macro project is stored in the file",
            explanation="Macros are small programs. In a file from a stranger they are a classic way to install malware.",
            recommendation="Do not press “Enable content” or “Enable editing”. Ask the sender through another channel first.",
            false_positive_notes="Some offices use macro files every day.",
            limitations="The macros were not run, and what they do was not judged."))
    if templates:
        known = all((urlparse(t).hostname or "").lower().endswith(tuple("." + d for d in _MICROSOFT)) for t in templates)
        out.append(_part(templates, category="active_content", title="The file loads its template from the internet",
            severity="high", confidence="medium" if known else "high",
            confidence_reason="the template address in the file" + (" is a Microsoft service that companies use" if known else
                              " is a website, known as template injection (MITRE ATT&CK T1221)"),
            explanation="Word fetches this template as soon as the file is opened. Attackers keep the harmful part there, so the file itself looks clean.",
            recommendation="Do not open the file in Word.",
            false_positive_notes="Companies keep shared templates on SharePoint."))
    if objects:
        out.append(_part(objects, category="active_content", title="The file loads outside content when it is opened",
            severity="high", confidence="high", confidence_reason="an object in the file is stored at a web address",
            explanation="Word fetches this object from a website. Several serious Word attacks started exactly like this.",
            recommendation="Do not open the file in Word.",
            false_positive_notes="Linked tables normally point to a file, not to a website."))
    if shares:
        out.append(_part(shares, **_SHARE))
    if fields:
        out.append(_part(fields, category="active_content", title="A hidden field can start a program", severity="high", confidence="high",
            confidence_reason="a DDE field in the text of the file",
            explanation="This old Word function runs a command when the file is opened and you answer “Yes” to a question.",
            recommendation="Do not open the file. If Word asks to update links, say no.",
            false_positive_notes="Very old documents used DDE to fetch numbers from Excel."))
    if programs:
        out.append(_part(programs, category="attachment", title="A program is packed inside the Word file", severity="high", confidence="high",
            confidence_reason="the name of a program inside a packed object",
            explanation="The file shows it as an icon. A double click starts the program.",
            recommendation="Do not click on anything in the file.",
            limitations="Judged by the name; the packed program was not opened."))
    if packed:
        out.append(_part(packed, category="attachment", title="Another file is packed inside the Word file", severity="low", confidence="medium",
            confidence_reason="a packed object in the file",
            explanation="The file carries another file, shown as an icon in the text.",
            recommendation="Do not open the packed file unless you expected it.",
            false_positive_notes="People attach spreadsheets to a report this way.", limitations="The packed file was not opened."))
    if pictures:
        out.append(_part(pictures, category="tracking", title="The file loads a picture from the internet", severity="low", confidence="high",
            confidence_reason="the picture is stored at a web address, not in the file",
            explanation="When the file is opened, that website can see when and from which address you did.",
            recommendation="Read it in Protected View if you do not know the sender.",
            false_positive_notes="Text copied from a website often keeps such pictures."))
    out += misleading_link(pairs, "link in the Word file")
    limits = [f"{skipped} part{'s' if skipped > 1 else ''} of the file could not be read."] if skipped else []
    # What the file fetches by itself matters most, so it is checked first.
    fetched = [t for t in templates + objects if re.match(r"https?://", t, re.IGNORECASE)]
    return {"findings": out, "limits": limits, "links": list(dict.fromkeys(fetched + links)), "text": "\n".join(texts).strip()}


# ── Entry points ────────────────────────────────────────────────────────────
def inspect(data: bytes, kind: str, name: str, codes: list[str], retrieved_at: str) -> dict:
    """
    { ran, locked, findings, limits, links, text }. `ran` is None for a picture,
    which has no parts to look at, and False when the parts could not be read.
    """
    result = {"ran": None, "locked": False, "findings": [], "limits": [], "links": [], "text": ""}
    reader = {"pdf": _inspect_pdf, "docx": _inspect_docx}.get(kind)
    if reader:
        try:
            result.update(reader(data), ran=True)
        except Exception as e:  # hostile or broken files fail in many ways; the text is still checked
            log.warning("the parts of a %s file could not be read: %r", kind, e)
            result["ran"] = False
        if result["locked"]:
            result["ran"] = False
    signals = [*_name_findings(name, kind), *result["findings"], *code_findings(codes)]
    result["findings"] = [Finding(retrieved_at=retrieved_at, **s).to_dict() for s in signals]
    return result


def verdict_of(findings: list[dict]) -> str:
    """How far findings about the file alone raise the verdict. They never make it safe."""
    strength = {(f["severity"], f["confidence"]) for f in findings}
    if ("high", "high") in strength:
        return "DANGEROUS"
    if strength & {("high", "medium"), ("medium", "high"), ("medium", "medium")}:
        return "SUSPICIOUS"
    return "UNKNOWN"
