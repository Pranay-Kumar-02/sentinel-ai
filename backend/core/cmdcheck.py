"""Paste-command checker: explain what a command would do before anyone runs it.

ClickFix pages (fake CAPTCHAs, "fix this error", fake meeting or AI-tool
pages) copy a command to the clipboard and tell the visitor to paste it into
the Windows Run box, PowerShell or the macOS Terminal. This module reads such a
command as text only, never runs it, peels off encoding layers (base64,
-EncodedCommand, character codes, string splitting, caret and backtick
escapes) and reports each behaviour it finds as an evidence-backed Finding.

Verdicts are DANGEROUS, SUSPICIOUS or UNKNOWN; never SAFE. Rules were tuned on
the dev half of docs/eval/cmdcheck-*.md and checked once on the held-out half.
"""
from __future__ import annotations

import base64
import binascii
import datetime as dt
import re

from core.findings import Finding

SOURCE = "Sentinel command rules"
MAX_INPUT = 20_000
MAX_LAYERS = 6
_SEVERITY_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}

_ZERO_WIDTH = re.compile("[\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]")
_B64 = r"[A-Za-z0-9+/]{16,}={0,2}"
_ENC_FLAG = re.compile(r"(?:powershell|pwsh)(?:\.exe)?\b[^\n|]{0,80}?(?<![\w-])-e(?:n(?:c(?:o(?:d(?:e(?:d(?:c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?)?)?)?)?)?)?)?"
                       r"\s+[\"']?(" + _B64 + ")", re.IGNORECASE)
_FROM_B64 = re.compile(r"frombase64string\s*\(\s*[\"'](" + _B64 + r")[\"']", re.IGNORECASE)
_SHELL_B64 = re.compile(r"(?:echo|printf)\s+(?:-n\s+)?[\"']?(" + _B64 + r")[\"']?\s*\|\s*base64\s+(?:-d|--decode|-D)\b"
                        r"|base64\s+(?:-d|--decode|-D)\s*<<<\s*[\"']?(" + _B64 + ")", re.IGNORECASE)
_CHAR_CODES = re.compile(r"\[char\[\]\]\s*\(\s*((?:\d{2,3}\s*,\s*){4,}\d{2,3})\s*\)"
                         r"|((?:\[char\]\s*\d{2,3}\s*\+\s*){4,}\[char\]\s*\d{2,3})", re.IGNORECASE)
_CONCAT = re.compile(r"([\"'])([^\"'\n]{0,200})\1\s*\+\s*(?=[\"'])")

_URL = re.compile(r"\b(?:https?|ftp)://[^\s\"'`<>|;)\]}]+", re.IGNORECASE)
_UNC = re.compile(r"\\\\([\w.-]+(?:@ssl)?(?:@\d+)?)\\[^\s\"']*", re.IGNORECASE)
_IP = re.compile(r"\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b")
_URL_IP = re.compile(r"(?:https?|ftp)://(?:\d{1,3}\.){3}\d{1,3}\b|(?:https?)://0x[0-9a-f]{8}\b|https?://\d{8,10}\b",
                     re.IGNORECASE)

_DOWNLOAD = re.compile(
    r"\b(iwr|invoke-webrequest|irm|invoke-restmethod|curl(?:\.exe)?|wget|downloadstring|downloadfile|downloaddata|"
    r"net\.webclient|start-bitstransfer|bitsadmin\b[^\n]{0,40}/transfer|certutil\b[^\n]{0,40}-urlcache|"
    r"msxml2\.(?:server)?xmlhttp|winhttp\.winhttprequest|system\.net\.http\.httpclient|httpclient\)?\.get\w*)\b",
    re.IGNORECASE)
_EXEC_REMOTE = re.compile(
    r"\b(iex|invoke-expression)\b|\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\|\s*(?:sudo\s+)?python[\d.]*\b|"
    r"\|\s*(?:py|node|perl|ruby)\b|scriptblock\]::create|\b(?:ba|z)?sh\s+-c\s+[\"']?\$\(\s*(?:curl|wget)|"
    r"&\s*\(\s*\[scriptblock\]|\.\s*\(\s*\[scriptblock\]|\|\s*&|;\s*&\s*\$\w+|start-process\s+\$\w+",
    re.IGNORECASE)
_REMOTE_LOLBIN = re.compile(
    r"\bmshta(?:\.exe)?\s+[\"']?(?:https?:|\\\\|vbscript:|javascript:)|"
    r"\bmsiexec(?:\.exe)?\b[^\n]{0,80}(?:/|-)(?:i|package)\s+[\"']?(?:https?:|\\\\)[^\n]{0,200}(?:/|-)q\w*\b|"
    r"\bmsiexec(?:\.exe)?\b[^\n]{0,40}(?:/|-)q\w*\b[^\n]{0,80}(?:/|-)(?:i|package)\s+[\"']?(?:https?:|\\\\)|"
    r"\bregsvr32(?:\.exe)?\b[^\n]{0,60}/i:\s*[\"']?(?:https?:|\\\\)|"
    r"\brundll32(?:\.exe)?\s+[\"']?\\\\|"
    r"\bfinger(?:\.exe)?\s+\S+@\S+[^\n]{0,40}\|\s*(?:cmd|powershell|iex|sh|bash)\b|"
    r"\bnslookup(?:\.exe)?\b[^\n]{0,80}(?:-q(?:uery)?=txt|-type=txt)[^\n]{0,80}(?:\||\bdo\b)|"
    r"\bfor\s+/f\b[^\n]{0,120}\b(?:nslookup|finger)\b|"
    r"\bresolve-dnsname\b[^\n]{0,80}-type\s+txt\b[^\n]{0,120}\.strings|"
    r"\bdavclnt\.dll|\bdavsetcookie\b|"
    r"\b(?:net\s+use|pushd)\s+\\\\[\w.-]+@ssl\b|\\\\[\w.-]+@ssl\\|\\davwwwroot\\",
    re.IGNORECASE)
_HIDDEN = re.compile(
    r"(?:powershell|pwsh)(?:\.exe)?\b[^\n|]{0,120}?(?<![\w-])-w(?:i(?:n(?:d(?:o(?:w(?:s(?:t(?:y(?:l(?:e)?)?)?)?)?)?)?)?)?)?\s+(?:h(?:i(?:d(?:d(?:e(?:n)?)?)?)?)?|1)\b|"
    r"\bconhost(?:\.exe)?\s+--headless\b|-windowstyle\s+hidden|showwindow\s*=\s*0|"
    r"\bstart\s+(?:\"\"\s+)?/min\b(?=[^\n]{0,200}\b(?:finger|nslookup|curl|powershell|mshta|msiexec|cmd)\b)|"
    r"\bcreatenowindow\s*=\s*\$?true",
    re.IGNORECASE)
_BYPASS = re.compile(r"(?<![\w-])-(?:ep|exec(?:utionpolicy)?)\s+(?:bypass|unrestricted)\b|"
                     r"set-executionpolicy\s+(?:-executionpolicy\s+)?(?:bypass|unrestricted)", re.IGNORECASE)
_TEMP_PATH = re.compile(r"%temp%|%tmp%|%appdata%|%localappdata%|%public%|%programdata%|\$env:(?:temp|tmp|appdata|"
                        r"localappdata|public|programdata|userprofile)|\\appdata\\|\\downloads\\|"
                        r"(?<![\w.])/tmp/|/private/tmp/|/var/tmp/|~/library/|/users/shared/", re.IGNORECASE)
_RUN_LOCAL = re.compile(r"\b(start(?:-process)?|wscript|cscript|mshta|rundll32|regsvr32|msiexec|powershell|"
                        r"chmod\s+\+x|open|bash|sh|python[\d.]*|node|\.\\|&\s*[\"']?\$)\b|&\s*\$\w+|\.\s*/",
                        re.IGNORECASE)
_DECOY = re.compile(
    r"(?:#|\brem\b|::)[^\n]{0,200}(verif\w*|captcha|robot|human|cloudflare|ray\s*id|recaptcha|hcaptcha|"
    r"authenticat\w*|security\s+check|confirm\w*|\u2705|\u2714|\u2713|i\s+am\s+not)",
    re.IGNORECASE)
_PAD = re.compile(r"\S\s{25,}(?:#|\brem\b|::)", re.IGNORECASE)
_DEFENDER = re.compile(r"add-mppreference\b[^\n]{0,60}-exclusion\w*|set-mppreference\b[^\n]{0,80}-disable\w*|"
                       r"\bsc(?:\.exe)?\s+(?:stop|config|delete)\s+windefend\b|"
                       r"spctl\s+--master-disable|\bcsrutil\s+disable", re.IGNORECASE)
_PERSIST = re.compile(r"\bschtasks(?:\.exe)?\b[^\n]{0,20}/create\b|register-scheduledtask\b|"
                      r"\\currentversion\\run(?:once)?\b|\\start menu\\programs\\startup\b|"
                      r"library/launch(?:agents|daemons)\b|launchctl\s+(?:load|bootstrap)\b|\bcrontab\b|"
                      r"new-service\b|\bsc(?:\.exe)?\s+create\b", re.IGNORECASE)
_QUARANTINE = re.compile(r"\bxattr\s+(?:-\w+\s+)*-(?:d|c|cr|rc)\b[^\n]{0,40}(?:com\.apple\.quarantine)?|"
                         r"\bxattr\s+-c\b", re.IGNORECASE)
_MAC_PASSWORD = re.compile(r"osascript\b[^\n]{0,200}display\s+dialog[^\n]{0,200}hidden\s+answer|"
                           r"\bdscl\s+\.\s+-authonly\b|\bsecurity\s+(?:find-generic-password|dump-keychain)\b",
                           re.IGNORECASE)
_CLEAR_TRACES = re.compile(r"\\explorer\\runmru\b|clear-history\b|remove-item\b[^\n]{0,80}consolehost_history|"
                           r"\bhistory\s+-c\b|wevtutil\s+cl\b", re.IGNORECASE)
_OSASCRIPT = re.compile(r"\bosascript\b", re.IGNORECASE)
_CARET = re.compile(r"[A-Za-z]\^[A-Za-z]")
_TICK = re.compile(r"[A-Za-z]`[A-Za-z]")
_PROGRAMS = re.compile(r"\b(powershell|pwsh|mshta|curl|cmd|invoke-expression|invoke-webrequest|iex|iwr)\b",
                       re.IGNORECASE)
_REVERSE = re.compile(r"\[-1\.\.-|\[array\]::reverse", re.IGNORECASE)
_CANONICAL = {"powershell": ("PowerShell", "Powershell"), "pwsh": (), "mshta": (), "curl": (), "cmd": (),
              "invoke-expression": ("Invoke-Expression",), "invoke-webrequest": ("Invoke-WebRequest",),
              "iex": ("Iex", "IEx"), "iwr": ("Iwr",)}
_ODD_PAYLOAD = re.compile(r"(?:https?://|\\\\)[^\s'\"|)]+\.(?:txt|png|jpe?g|gif|ico|mp3|mp4|pdf|log|dat|css|"
                          r"woff2?|svg|webp|xml|json)\b", re.IGNORECASE)
_PS_RUNS = re.compile(r"(?<![\w-])-(?:c|co|com|comm|comma|comman|command|e|ec|enc\w*|f|file)\b|\$\w+\s*=",
                      re.IGNORECASE)
CONTEXTS = ("unknown", "told_by_page", "installing")
_PRIVATE_IP = re.compile(r"^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|0\.)")

PLATFORM_HINTS = (
    ("windows", re.compile(r"\b(powershell|pwsh|cmd(?:\.exe)?|mshta|msiexec|rundll32|regsvr32|certutil|bitsadmin|"
                           r"wscript|cscript|conhost|iex|iwr|irm|invoke-\w+|start-process|%temp%|\$env:)\b|%\w+%",
                           re.IGNORECASE)),
    ("macos", re.compile(r"\b(osascript|xattr|launchctl|open\s+-a|/applications/|~/library|dscl|spctl|hdiutil)\b",
                         re.IGNORECASE)),
    ("linux_or_macos", re.compile(r"\|\s*(?:sudo\s+)?(?:ba|z)?sh\b|\b(?:ba|z)?sh\s+-c\b|\bchmod\s+\+x\b|\bnohup\b",
                                  re.IGNORECASE)),
)


def defang(value: str) -> str:
    """Make a URL or host unclickable: hxxps://example[.]com/x."""
    v = re.sub(r"^http", "hxxp", value, flags=re.IGNORECASE)
    v = re.sub(r"^ftp", "fxp", v, flags=re.IGNORECASE)
    head, sep, tail = v.partition("://")
    if sep:
        host, slash, rest = tail.partition("/")
        return head + sep + host.replace(".", "[.]") + slash + rest
    return v.replace(".", "[.]")


def _b64(s: str) -> str | None:
    try:
        raw = base64.b64decode(s + "=" * (-len(s) % 4), validate=False)
    except (binascii.Error, ValueError):
        return None
    if len(raw) >= 4 and raw[1::2].count(0) > len(raw) // 4:
        text = raw.decode("utf-16-le", "replace")
    else:
        text = raw.decode("utf-8", "replace")
    if len(text) < 8:
        return None
    ascii_ok = sum(32 <= ord(c) < 127 or c in "\r\n\t" for c in text)
    letters = sum(c.isalpha() for c in text)
    return text if ascii_ok / len(text) > 0.9 and letters / len(text) > 0.4 and " " in text else None


def _normalise(text: str) -> tuple[str, list[str]]:
    """Undo cosmetic obfuscation; return the cleaned text and which tricks were seen."""
    tricks = []
    if _ZERO_WIDTH.search(text):
        tricks.append("invisible characters")
        text = _ZERO_WIDTH.sub("", text)
    if len(_CARET.findall(text)) >= 2:
        tricks.append("caret (^) escapes inside words")
        text = re.sub(r"(?<=[A-Za-z0-9])\^(?=[A-Za-z0-9])", "", text)
    if len(_TICK.findall(text)) >= 2:
        tricks.append("backtick escapes inside words")
        text = re.sub(r"(?<=[A-Za-z])`(?=[A-Za-z])", "", text)
    for m in _PROGRAMS.finditer(text):
        w = m.group(0)
        ok = {w.lower(), w.upper(), w.capitalize(), *_CANONICAL.get(w.lower(), ())}
        if w not in ok:
            tricks.append(f"mixed-case program name ({w})")
            break
    if len(_CONCAT.findall(text)) >= 2:
        tricks.append("strings split into pieces")
        prev = None
        while prev != text:
            prev = text
            text = re.sub(r"([\"'])([^\"'\n]{0,200})\1\s*\+\s*\1([^\"'\n]{0,200})\1", r"\1\2\3\1", text)
    if _REVERSE.search(text):
        tricks.append("reversed strings")
    return text, tricks


def _layers(text: str) -> list[dict]:
    """Decode nested encodings, at most MAX_LAYERS deep."""
    out, queue, seen = [], [text], set()
    while queue and len(out) < MAX_LAYERS:
        cur = queue.pop(0)
        for kind, rx in (("PowerShell -EncodedCommand", _ENC_FLAG), ("FromBase64String", _FROM_B64),
                         ("base64 piped to a decoder", _SHELL_B64)):
            for m in rx.finditer(cur):
                blob = next(g for g in m.groups() if g)
                if blob in seen:
                    continue
                seen.add(blob)
                dec = _b64(blob)
                if dec:
                    dec = _normalise(dec)[0]
                    out.append({"kind": kind, "decoded": dec[:4000]})
                    queue.append(dec)
        for m in _CHAR_CODES.finditer(cur):
            nums = re.findall(r"\d{2,3}", m.group(0))
            dec = "".join(chr(int(n)) for n in nums if 9 <= int(n) < 127)
            if dec and dec not in seen:
                seen.add(dec)
                out.append({"kind": "character codes", "decoded": dec[:4000]})
                queue.append(dec)
    return out[:MAX_LAYERS]


def _platform(text: str) -> str:
    for name, rx in PLATFORM_HINTS:
        if rx.search(text):
            return name
    return "unknown"


def _indicators(text: str) -> dict:
    urls = list(dict.fromkeys(u.rstrip(".,'\"") for u in _URL.findall(text)))[:20]
    hosts = []
    for u in urls:
        h = re.sub(r"^[a-z]+://", "", u, flags=re.IGNORECASE).split("/")[0].split(":")[0].lower()
        if h and h not in hosts:
            hosts.append(h)
    for m in _UNC.finditer(text):
        h = m.group(1).split("@")[0].lower()
        if h and h not in hosts:
            hosts.append(h)
    for m in re.finditer(r"\bfinger(?:\.exe)?\s+\S+@([\w.-]+)", text, re.IGNORECASE):
        if m.group(1).lower() not in hosts:
            hosts.append(m.group(1).lower())
    ips = list(dict.fromkeys(_IP.findall(text)))[:20]
    return {"urls": [defang(u) for u in urls], "hosts": [defang(h) for h in hosts[:20]], "ips": [defang(i) for i in ips]}


def check(command: str, context: str = "unknown") -> dict:
    """Assess a pasted command. Pure text analysis; nothing is executed or fetched.

    context: "told_by_page" when a web page, pop-up, call or message told the user to run it;
    "installing" when the user is installing software they chose; otherwise "unknown".
    """
    command = (command or "")[:MAX_INPUT]
    context = context if context in CONTEXTS else "unknown"
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    findings: list[Finding] = []

    def add(**kw):
        kw.setdefault("confidence", "medium")
        findings.append(Finding(source=SOURCE, retrieved_at=now, **kw))

    clean, tricks = _normalise(command)
    layers = _layers(clean)
    corpus = "\n".join([clean] + [la["decoded"] for la in layers])
    platform = _platform(corpus)
    ind = _indicators(corpus)

    download = _DOWNLOAD.search(corpus)
    execute = _EXEC_REMOTE.search(corpus)
    lolbin = _REMOTE_LOLBIN.search(corpus)
    hidden = _HIDDEN.search(corpus)
    temp = _TEMP_PATH.search(corpus)
    url_ip = next((m for m in _URL_IP.finditer(corpus)
                   if not _PRIVATE_IP.match(re.sub(r"^[a-z]+://", "", m.group(0), flags=re.IGNORECASE))), None)

    if download and execute:
        add(category="execution", title="Downloads code from the internet and runs it",
            entity=(ind["hosts"][0] if ind["hosts"] else download.group(0))[:80], severity="medium",
            confidence="high", confidence_reason="A download command is followed by a command that runs what it fetched.",
            explanation="This fetches a script or program from the internet and runs it straight away, with your "
                        "permissions. What it does depends entirely on that file, which can change at any time.",
            recommendation="Only run this if you chose to install software and copied the command from that "
                           "project's own website. Never run it because a web page told you to verify something.",
            false_positive_notes="Official installers (Homebrew, rustup, uv and others) work this way too.")
    elif download:
        add(category="download", title="Downloads a file from the internet", entity=download.group(0)[:80],
            severity="low" if not temp else "medium",
            confidence_reason="Download command matched; nothing shows it being run in this text.",
            explanation="The command fetches a file" + (" into a temporary or hidden folder" if temp else "") + ".",
            recommendation="Check where it downloads from before running it.")
    if lolbin:
        add(category="execution", title="Uses a built-in Windows or macOS tool to fetch and run code",
            entity=lolbin.group(0)[:80], severity="high",
            confidence_reason="mshta, msiexec, regsvr32 or rundll32 loading from the network, finger, DNS TXT "
                              "lookups and WebDAV shares are standard ClickFix delivery tricks.",
            explanation="Attackers use trusted system programs to download and start malware so security tools "
                        "are less likely to notice.",
            recommendation="Do not run this. No legitimate website needs you to do this.")
    if temp and _RUN_LOCAL.search(corpus) and (download or lolbin):
        add(category="execution", title="Saves a file in a temporary or user folder and runs it",
            entity=temp.group(0)[:60], severity="medium",
            confidence_reason="Downloaded files placed in temp or profile folders and launched there are typical "
                              "of malware droppers.",
            explanation="The command drops a file where you will not see it and starts it.",
            recommendation="Do not run this.")
    if url_ip:
        add(category="infrastructure", title="Downloads from a bare IP address, not a website name",
            entity=defang(url_ip.group(0)), severity="high",
            confidence_reason="Legitimate installers use named, HTTPS websites; raw IP addresses are typical of "
                              "short-lived attack servers.",
            explanation="The address has no domain name, so there is no organisation you could check behind it.",
            recommendation="Do not run this.")
    odd = _ODD_PAYLOAD.search(corpus) if (execute or lolbin) else None
    if odd:
        add(category="deception", title="Runs a download disguised as a harmless file type",
            entity=defang(odd.group(0))[:100], severity="high", confidence="medium",
            confidence_reason="Installers fetch .ps1, .sh or .msi files; running the contents of a .txt, image or "
                              "media file is a way to make a payload look harmless.",
            explanation="The command runs what it downloads, but the file is named like text, an image or media.",
            recommendation="Do not run this.")
    if hidden:
        runs_code = bool(_PS_RUNS.search(corpus) or download or execute or lolbin or layers)
        add(category="evasion", title="Hides its window while it runs", entity=hidden.group(0)[:60],
            severity="high" if runs_code else "medium", confidence="high",
            confidence_reason="Hidden or headless windows (-w hidden, conhost --headless, start /min) are used in "
                              "nearly all ClickFix PowerShell commands.",
            explanation="It runs without showing you anything, so you cannot see what it does.",
            recommendation="Treat hidden-window commands from a web page as malware.")
    if layers:
        add(category="obfuscation", title="Hides its real instructions in encoded text",
            entity=", ".join(dict.fromkeys(la["kind"] for la in layers)), severity="medium", confidence="high",
            confidence_reason="Encoded payloads were found and decoded; the decoded text is shown below.",
            explanation="The command contains encoded text that it decodes and runs, so what it does cannot be "
                        "read at a glance. Sentinel decoded it for you.",
            recommendation="Read the decoded layers. Legitimate instructions for users are rarely encoded.")
    if tricks:
        add(category="obfuscation", title="Disguises its text to slip past filters", entity=", ".join(tricks)[:120],
            severity="medium",
            confidence_reason="Escapes inside words, mixed case, split strings and invisible characters change "
                              "nothing for the computer and only make the command harder to recognise.",
            explanation="The command is written in a deliberately confusing way: " + ", ".join(tricks) + ".",
            recommendation="Do not run commands that hide what they are.")
    decoy = _DECOY.search(clean) or _PAD.search(clean)
    if decoy and (download or execute or lolbin or hidden or layers or platform != "unknown"):
        add(category="deception", title="Ends with a fake verification message", entity=decoy.group(0)[:80].strip(),
            severity="high", confidence="high",
            confidence_reason="A trailing comment such as \"I am not a robot - Verification ID\" is how ClickFix "
                              "makes the Run box show something harmless while the command runs.",
            explanation="The comment at the end exists only so you see a reassuring message instead of the command.",
            recommendation="Do not run this. Real CAPTCHAs never ask you to paste anything.")
    active = bool(download or execute or lolbin or layers or hidden)
    for rx, cat, title, why, standalone in (
        (_DEFENDER, "evasion", "Turns off or bypasses security protection",
         "Adding antivirus exclusions or disabling Gatekeeper/SIP opens the door for malware.", "medium"),
        (_PERSIST, "persistence", "Sets itself to start again after a restart",
         "Scheduled tasks, Run keys, LaunchAgents and cron entries keep malware running.", "low"),
        (_QUARANTINE, "evasion", "Removes macOS's download safety check",
         "xattr -d com.apple.quarantine stops macOS from checking a downloaded app before it opens.", "medium"),
        (_MAC_PASSWORD, "credential_theft", "Asks for or reads your password",
         "Fake password dialogs and keychain reads are how Mac infostealers (such as AMOS) take credentials.", "high"),
        (_CLEAR_TRACES, "evasion", "Erases the record of what was run",
         "Clearing Run-box or shell history hides the attack from you and from investigators.", "low"),
    ):
        m = rx.search(corpus)
        if m:
            # Admin commands are normal on their own; alongside a download or hidden run they are not.
            sev = "high" if active or standalone == "high" else standalone
            if "runmru" in m.group(0).lower():
                sev = "high"
            add(category=cat, title=title, entity=m.group(0)[:80], severity=sev,
                confidence="high" if sev == "high" else "medium",
                confidence_reason="Matched a specific command for this behaviour"
                                  + ("" if sev == "high" else "; on its own it is also a normal admin task") + ".",
                explanation=why, recommendation="Do not run this unless you know exactly why you need it.")
    bypass = _BYPASS.search(corpus)
    if bypass:
        add(category="evasion", title="Skips PowerShell's script safety setting", entity=bypass.group(0)[:60],
            severity="low",
            confidence_reason="Execution-policy bypass is common in attacks and also in some official installers.",
            explanation="It tells PowerShell to run scripts it would otherwise block.",
            recommendation="Fine only for an installer you chose; suspicious from any web page.")
    if _OSASCRIPT.search(corpus) and (download or execute):
        add(category="execution", title="Runs AppleScript together with a download", entity="osascript",
            severity="medium", confidence_reason="Mac ClickFix lures use osascript to run fetched scripts.",
            explanation="AppleScript can show fake dialogs and control other apps.",
            recommendation="Do not run this unless you wrote it.")

    findings.sort(key=lambda f: _SEVERITY_RANK[f.severity], reverse=True)
    ranks = [_SEVERITY_RANK[f.severity] for f in findings]
    risky_extra = {f.category for f in findings if _SEVERITY_RANK[f.severity] >= 2
                   and f.title != "Downloads code from the internet and runs it"}
    told = context == "told_by_page"
    if any(r >= 3 for r in ranks) or (download and execute and risky_extra) or (hidden and (bypass or layers)) \
            or (told and any(r >= 2 for r in ranks)):
        verdict = "DANGEROUS"
        summary = ("A web page telling you to run a command that downloads or runs code is the ClickFix attack. "
                   "Do not run it." if told and not any(r >= 3 for r in ranks)
                   else "This matches how ClickFix and similar attacks install malware. Do not run it.")
    elif any(r >= 2 for r in ranks):
        verdict = "SUSPICIOUS"
        summary = ("This command downloads or runs code. Only run it if you chose to install something and "
                   "copied it from that project's official site.")
    else:
        verdict = "UNKNOWN"
        summary = ("No known attack pattern found. That does not make it safe: only run commands you "
                   "understand, from a source you chose.")

    return {
        "verdict": verdict,
        "summary": summary,
        "context": context,
        "platform": platform,
        "steps": _steps(findings),
        "findings": [f.to_dict() for f in findings],
        "decoded_layers": layers,
        "indicators": ind,
        "advice": "No real CAPTCHA, video call, browser update or support page asks you to paste a command into "
                  "Run, PowerShell or Terminal. If a page did, close it.",
        "limitations": "Judged as text only. Sentinel never runs the command or downloads its files, so it cannot "
                       "see what a downloaded file would do.",
        "truncated": len(command) >= MAX_INPUT,
    }


_STEP_ORDER = ("Hides its window while it runs", "Hides its real instructions in encoded text",
               "Disguises its text to slip past filters", "Downloads from a bare IP address, not a website name",
               "Uses a built-in Windows or macOS tool to fetch and run code", "Downloads a file from the internet",
               "Downloads code from the internet and runs it", "Runs a download disguised as a harmless file type",
               "Saves a file in a temporary or user folder and runs it",
               "Runs AppleScript together with a download", "Asks for or reads your password",
               "Removes macOS's download safety check", "Turns off or bypasses security protection",
               "Sets itself to start again after a restart", "Erases the record of what was run",
               "Ends with a fake verification message")


def _steps(findings: list[Finding]) -> list[str]:
    titles = {f.title for f in findings}
    return [t for t in _STEP_ORDER if t in titles]
