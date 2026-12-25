from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from core.analyzer import full_analysis
from core.domain import hostname_from, is_official
from core.urls import extract_urls
from engines.osint import run_osint
from core.fileparts import clean_name, only_payments, verdict_of
from engines.forensics import run_forensics
from engines.email_forensics import analyze_email_headers
from engines import threat_feed
from engines.threat_feed import fetch_recent_threats
from core import aiproviders, vulnintel
from core.errors import public_error
from routers.breach import breach_details
from contextlib import asynccontextmanager
import os
import asyncio
import httpx
import uvicorn

# ── Start-up ──────────────────────────────────────────────────────────────
async def load_lists():
    """Fetch the daily lists before anyone asks; otherwise the first visitor waits for them."""
    async with httpx.AsyncClient(timeout=20.0) as client:
        for exc in await asyncio.gather(vulnintel.FEEDS.ensure(), breach_details(client), return_exceptions=True):
            if isinstance(exc, Exception):
                public_error(exc, "start-up lists")  # loaded again on first use


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(load_lists())
    yield
    task.cancel()


# ── App Setup ─────────────────────────────────────────────────────────────
app = FastAPI(
    title="Sentinel AI",
    description="Enterprise Cyber Threat Intelligence Platform",
    version="3.0.0",
    lifespan=lifespan,
)
from routers.breach import router as breach_router
app.include_router(breach_router)
from routers.typosquat import router as typosquat_router
app.include_router(typosquat_router)
from routers.cve import router as cve_router
app.include_router(cve_router)
from routers.deps import router as deps_router
app.include_router(deps_router)
from routers.ctwatch import router as ctwatch_router
app.include_router(ctwatch_router)
from routers.cmdcheck import router as cmdcheck_router
app.include_router(cmdcheck_router)
from routers.wfaudit import router as wfaudit_router
from routers.repocheck import router as repocheck_router
from routers.attacks import router as attacks_router
app.include_router(wfaudit_router)
app.include_router(repocheck_router)
app.include_router(attacks_router)
from routers.chat import router as chat_router
app.include_router(chat_router)
from routers.qr import router as qr_router
from core.uploads import EXTENSIONS, read_upload, sniff_type
from core.ratelimit import RateLimitMiddleware
from pathlib import Path
app.include_router(qr_router)
# ── CORS ──────────────────────────────────────────────────────────────────
# FIX: allow_origins=["*"] combined with allow_credentials=True is invalid
# per the CORS spec — browsers reject a wildcard origin when credentials
# are involved. It wasn't visibly breaking anything only because the
# frontend doesn't currently send credentials — but it's a landmine for
# the first time auth/cookies get added, and "*" also means literally any
# website on the internet can call this API from a visitor's browser, not
# just your own frontend.
#
# ALLOWED_ORIGINS is a comma-separated env var — set it on Render once you
# know your real deployed frontend URL (e.g.
# "https://sentinel-ai.onrender.com"). Local Vite dev origins are included
# by default so local development keeps working without any setup.
_default_origins = [
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:5174", "http://127.0.0.1:5174",
    "https://sentinel-ai-two-beryl.vercel.app",  # the Vercel copy of the site
]
_extra_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
ALLOWED_ORIGINS = _default_origins + _extra_origins

# Added before CORS so CORS wraps it: 429/413 responses still carry CORS
# headers and reach the frontend as readable errors.
app.add_middleware(RateLimitMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Verdict severity ranking ────────────────────────────────────────────
# Single source of truth for verdict escalation. Previously /fullscan and
# /forensics/upload each had their own hand-rolled if/elif chain that only
# escalated in narrow cases — e.g. a SUSPICIOUS OSINT result only upgraded
# the verdict if the LLM verdict was exactly "SAFE", silently doing nothing
# if the LLM verdict was "UNKNOWN" (a real, common fallback value). /analyze/
# email already had the correct fix — a proper rank-based comparison — this
# just makes every endpoint use that same correct logic instead of three
# different, inconsistent implementations.
VERDICT_RANK = {"SAFE": 0, "UNKNOWN": 1, "SUSPICIOUS": 2, "DANGEROUS": 3, "CRITICAL": 4}


def escalate_verdict(current: str, candidates) -> str:
    """
    Returns the most severe verdict among `current` and every verdict in
    `candidates` (e.g. OSINT results), using a real severity ranking instead
    of a fragile if/elif chain. Never downgrades, always escalates correctly
    regardless of what the starting verdict happens to be.
    """
    best = current
    for v in candidates:
        if VERDICT_RANK.get(v, 0) > VERDICT_RANK.get(best, 0):
            best = v
    return best


def links_to_scan(urls: list[str], limit: int = 3) -> list[str]:
    """One link per site, sites that are not a known brand's own first: a scam
    mail often carries several real links around the bad one."""
    per_site: dict[str, str] = {}
    for url in urls:
        per_site.setdefault(hostname_from(url), url)
    return sorted(per_site.values(), key=lambda u: is_official(hostname_from(u)))[:limit]


async def scan_links(urls: list[str]) -> list[dict]:
    results = await asyncio.gather(*(run_osint(u) for u in urls), return_exceptions=True)
    return [r for r in results if isinstance(r, dict)]


def link_verdicts(osint_results: list[dict]) -> list[str]:
    # UNKNOWN means a link could not be checked; it must not lower or raise the rest.
    return [v for v in (o.get("overall_verdict", "SAFE") for o in osint_results) if v != "UNKNOWN"]


# ── Request Models ────────────────────────────────────────────────────────

class AnalysisRequest(BaseModel):
    text: str


class OSINTRequest(BaseModel):
    url: str


class FullScanRequest(BaseModel):
    text: str
    run_osint: bool = True


class EmailRequest(BaseModel):
    raw_email: str

# ── Routes ────────────────────────────────────────────────────────────────
@app.get("/")
async def root():
    return {
        "name":    "Sentinel AI",
        "version": "3.0.0",
        "status":  "operational",
        "engines": [
            "LLM Threat Analysis",
            "OSINT Engine",
            "Forensics Engine",
            "VirusTotal",
            "WHOIS",
            "IP Geolocation",
            "Google Safe Browsing",
            "Typosquatting Detection",
            "Screenshot OCR",
            "QR Code Decoder",
            "PDF Analyzer",
            "DOCX Analyzer",
            "Live Threat Feed (URLhaus)",
        ],
    }

@app.get("/health")
async def health():
    # Render sets RENDER_GIT_COMMIT; scripts/smoke_live.py uses it to tell when
    # a deploy is live. None anywhere else.
    return {"status": "healthy", "version": "3.0.0", "commit": os.getenv("RENDER_GIT_COMMIT"),
            "ai": aiproviders.status()}

@app.post("/analyze")
async def analyze(request: AnalysisRequest):
    """Core LLM threat analysis."""
    if not request.text.strip():
        raise HTTPException(400, "Input cannot be empty")
    if len(request.text) > 10000:
        raise HTTPException(400, "Input too long. Max 10000 chars.")
    try:
        return await full_analysis(request.text)
    except Exception as e:
        raise HTTPException(500, f"Analysis failed: {public_error(e, 'Analysis failed')}")

@app.post("/osint")
async def osint(request: OSINTRequest):
    """OSINT investigation on a URL/domain."""
    if not request.url.strip():
        raise HTTPException(400, "URL cannot be empty")
    try:
        return await run_osint(request.url)
    except Exception as e:
        raise HTTPException(500, f"OSINT scan failed: {public_error(e, 'OSINT scan failed')}")

@app.post("/fullscan")
async def fullscan(request: FullScanRequest):
    """Master endpoint — LLM + OSINT combined."""
    if not request.text.strip():
        raise HTTPException(400, "Input cannot be empty")
    try:
        # The links are checked while the AI reads the text, not after it.
        early = links_to_scan(extract_urls(request.text)) if request.run_osint else []
        llm_result, osint_results = await asyncio.gather(full_analysis(request.text), scan_links(early))
        if request.run_osint:
            found = links_to_scan(llm_result.get("auto_extracted", {}).get("urls", []))
            osint_results += await scan_links([u for u in found if u not in early])

        master_verdict = escalate_verdict(llm_result.get("summary", {}).get("verdict", "UNKNOWN"),
                                          link_verdicts(osint_results))

        return {
            "master_verdict": master_verdict,
            "llm_analysis":   llm_result,
            "osint_results":  osint_results,
            "urls_scanned":   len(osint_results),
            "summary": {
                "verdict":          master_verdict,
                "analysis_mode":    llm_result.get("summary", {}).get("analysis_mode", "ai"),
                "ai_status":        llm_result.get("summary", {}).get("ai_status", "ok"),
                "confidence":       llm_result.get("summary", {}).get("confidence", 0),
                "attack_type":      llm_result.get("summary", {}).get("attack_type", "Unknown"),
                "severity":         llm_result.get("summary", {}).get("severity", "UNKNOWN"),
                "osint_risk_scores":    [o.get("risk_score", 0) for o in osint_results],
                "total_risk_flags":     sum(len(o.get("risk_flags", [])) for o in osint_results),
            }
        }
    except Exception as e:
        raise HTTPException(500, f"Full scan failed: {public_error(e, 'Full scan failed')}")

@app.post("/forensics/upload")
async def forensics_upload(file: UploadFile = File(...)):
    """
    Phase 3 — Forensics Engine.
    Upload screenshot, QR code, PDF, or DOCX.
    Extracts text/URLs then runs full threat analysis.
    """
    # Size is capped while reading; the type comes from the file's own bytes,
    # never from the client-supplied content type or file name.
    file_bytes = await read_upload(file)
    real_type = sniff_type(file_bytes)
    if real_type is None:
        raise HTTPException(400, "Unsupported file type. Upload a PNG, JPEG, WEBP, BMP, PDF or DOCX file.")
    safe_name = Path(clean_name(file.filename or "uploaded_file")).stem[:100] + EXTENSIONS[real_type]

    try:
        # Step 1 — Extract content from file
        forensics_result = await run_forensics(
            file_bytes    = file_bytes,
            filename      = safe_name,
            content_type  = real_type,
            original_name = file.filename,
        )
        file_verdict = verdict_of(forensics_result.get("findings", []))

        if not forensics_result.get("ready_for_analysis"):
            return {
                "forensics":       forensics_result,
                "llm_analysis":    None,
                "osint_results":   [],
                "master_verdict":  file_verdict,
                "error":           forensics_result.get("error", "Could not extract content from file"),
                "summary": {
                    "verdict":    file_verdict,
                    "confidence": 0,
                    "severity":   "UNKNOWN",
                }
            }

        # Step 2 — Run LLM analysis on extracted text
        extracted_text = forensics_result.get("extracted_text", "")
        analysis_input = f"""
FILE FORENSICS ANALYSIS
File: {forensics_result.get('filename')}
Type: {forensics_result.get('file_type')}
Extracted Content:
{extracted_text}
"""
        # Step 3 — The links in the file, checked while the AI reads the text
        all_urls = forensics_result.get("extracted_urls", [])
        llm_result, osint_results = await asyncio.gather(
            full_analysis(analysis_input, urls=all_urls, file_facts=[f["title"] for f in forensics_result.get("findings", [])],
                          ask_ai=not only_payments(forensics_result.get("qr_values", []))),
            scan_links(links_to_scan(all_urls)))

        # Step 4 — Master verdict. What the file can do counts as much as what it
        # says, but finding nothing there (UNKNOWN) must not undo a SAFE answer.
        master_verdict = escalate_verdict(llm_result.get("summary", {}).get("verdict", "UNKNOWN"),
                                          [*link_verdicts(osint_results), *([file_verdict] if file_verdict != "UNKNOWN" else [])])

        return {
            "forensics":      forensics_result,
            "llm_analysis":   llm_result,
            "osint_results":  osint_results,
            "master_verdict": master_verdict,
            "summary": {
                "verdict":     master_verdict,
                "confidence":  llm_result.get("summary", {}).get("confidence", 0),
                "attack_type": llm_result.get("summary", {}).get("attack_type", "Unknown"),
                "severity":    llm_result.get("summary", {}).get("severity", "UNKNOWN"),
            }
        }

    except Exception as e:
        raise HTTPException(500, f"Forensics analysis failed: {public_error(e, 'Forensics analysis failed')}")


@app.post("/analyze/email")
async def analyze_email(request: EmailRequest):
    """
    Phase 4 — Email Header Forensics.
    Paste raw email source including headers.
    """
    if not request.raw_email.strip():
        raise HTTPException(400, "Email content cannot be empty")
    if len(request.raw_email) > 50000:
        raise HTTPException(400, "Email too large. Max 50KB.")
    try:
        # Step 1 — Full email header analysis
        email_result = await analyze_email_headers(request.raw_email)

        # Step 2 — LLM analysis on email body + findings
        analysis_input = f"""
EMAIL FORENSICS ANALYSIS

From: {email_result.get('parsed_headers', {}).get('from', 'Unknown')}
Subject: {email_result.get('parsed_headers', {}).get('subject', 'Unknown')}
Sender Domain: {email_result.get('sender_domain', 'Unknown')}

Authentication Results:
- SPF: {email_result.get('authentication', {}).get('spf', {}).get('status', 'Unknown')} — {email_result.get('authentication', {}).get('spf', {}).get('risk', '')}
- DKIM: {email_result.get('authentication', {}).get('dkim', {}).get('status', 'Unknown')} — {email_result.get('authentication', {}).get('dkim', {}).get('risk', '')}
- DMARC: {email_result.get('authentication', {}).get('dmarc', {}).get('status', 'Unknown')} — {email_result.get('authentication', {}).get('dmarc', {}).get('risk', '')}

Display Name Issues: {email_result.get('display_name_analysis', {}).get('issues', [])}
Risk Flags: {email_result.get('risk_flags', [])}
URLs in body: {email_result.get('body_urls', [])}
Originating IP: {email_result.get('originating_ip', 'Unknown')}
Geo Location: {email_result.get('geo_location', {})}

Email Body Preview:
{email_result.get('body_preview', '')}

Analyze this email for threats, phishing, BEC, spoofing, or malicious intent.
"""
        # Step 3 — The links in the body, checked while the AI reads the email
        body_urls = email_result.get("body_urls", [])
        llm_result, osint_results = await asyncio.gather(
            full_analysis(analysis_input, urls=body_urls), scan_links(links_to_scan(body_urls)))

        # Step 4 — Final master verdict
        # Use highest severity between email forensics and LLM
        email_verdict = email_result.get("overall_verdict", "UNKNOWN")
        llm_verdict   = llm_result.get("summary", {}).get("verdict", "UNKNOWN")

        master_verdict = escalate_verdict(email_verdict, [llm_verdict])
        master_verdict = escalate_verdict(master_verdict, link_verdicts(osint_results))

        return {
            "master_verdict":   master_verdict,
            "email_forensics":  email_result,
            "llm_analysis":     llm_result,
            "osint_results":    osint_results,
            "summary": {
                "verdict":        master_verdict,
                "confidence":     llm_result.get("summary", {}).get("confidence", 0),
                "attack_type":    llm_result.get("summary", {}).get("attack_type", "Unknown"),
                "severity":       llm_result.get("summary", {}).get("severity", "UNKNOWN"),
                "risk_score":     email_result.get("risk_score", 0),
                "risk_flags":     email_result.get("risk_flags", []),
                "hop_count":      email_result.get("hop_count", 0),
                "spf_status":     email_result.get("authentication", {}).get("spf", {}).get("status", "Unknown"),
                "dkim_status":    email_result.get("authentication", {}).get("dkim", {}).get("status", "Unknown"),
                "dmarc_status":   email_result.get("authentication", {}).get("dmarc", {}).get("status", "Unknown"),
            }
        }
    except Exception as e:
        raise HTTPException(500, f"Email analysis failed: {public_error(e, 'Email analysis failed')}")


@app.get("/threat-feed/live")
async def threat_feed_live(limit: int = 30):
    """
    Phase 5 — Real Live Threat Feed.
    Returns real malicious URLs recently reported to URLhaus (abuse.ch),
    transformed into Sentinel's threat item format. Cached for 5 minutes
    to respect URLhaus's fair-use rate limit — replaces the old frontend
    random-data simulator entirely.
    """
    limit = max(1, min(limit, 100))
    if not threat_feed.URLHAUS_AUTH_KEY:
        # A deployment choice, not a server fault: say so plainly (503) so
        # clients can show "feed not configured" instead of a crash message.
        raise HTTPException(503, "Threat feed not configured: set URLHAUS_AUTH_KEY (free key from auth.abuse.ch).")
    try:
        items = await fetch_recent_threats(limit=limit)
        return {"items": items, "count": len(items), "source": "URLhaus (abuse.ch)"}
    except Exception as e:
        raise HTTPException(502, f"Threat feed upstream failed: {public_error(e, 'Threat feed fetch failed')}")

# ── Run ───────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)