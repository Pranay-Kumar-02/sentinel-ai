# Sentinel AI — Vision

*Reconstructed 2026-12-21 from README.md, UPDATES.md, the git history (102 commits, 2026-06-24 → 2026-11-24) and the code. **[V]** = verified in code or documents; **[A]** = assumption or interpretation.*

## 1. The original vision

**Problem [V, README "Why This Exists"]:** real threat intelligence is priced for enterprises. Students, independent analysts, small teams and ordinary people who receive a suspicious message get either a single free-tier checker or nothing.

**Promise [V]:** not a smaller enterprise product, but the same standard of rigor under different constraints: *no budget, no team, and "a genuine commitment to the data being real."* The README explicitly contrasts Sentinel's live map with "simulated, decorative" attack maps.

**Core idea [V, "How It Works", "The Verdict Engine"]:** no single source decides a verdict. Two independent tracks (LLM reasoning over the content; OSINT over the URLs/domains) are reconciled by one severity-ranked escalation rule (SAFE < UNKNOWN < SUSPICIOUS < DANGEROUS < CRITICAL). Missing sources lower confidence instead of counting as clean.

**Explanation as a feature [V, "AI Copilot"]:** the goal is that users learn *why*, so they recognise the next attack without the tool.

**Users [V/A]:** in priority order as written: students, independent analysts, small teams, the public (WhatsApp/SMS/bank scams, with an Indian focus: SBI, HDFC, UPI, ₹). Security professionals are an aspiration [A], not the current core.

**Stated direction [V, README "What's Next", UPDATES 0.5–1.0]:** personal security score, attack surface monitor, CVE explorer, investigation workspace, browser extension (Sentinel Guard), public API, and a community threat-intelligence network. UPDATES.md also lists campaign clustering, case management and brand protection.

## 2. What exists today

| Capability | Status | Evidence |
|---|---|---|
| Threat Scanner (LLM + OSINT, escalation) | **Working**; LLM via OpenRouter free router, so model varies per request | `core/analyzer.py`, `/analyze`, `/fullscan` |
| OSINT Recon (VirusTotal, Safe Browsing, RDAP, IP location, typosquatting) | **Working**; 3 sources need API keys | `engines/osint.py` |
| Forensics Lab (image OCR, PDF, DOCX, QR) | **Working**; OCR needs Tesseract on the host | `engines/forensics.py`, `routers/qr.py` |
| Email Analyzer (headers, SPF/DKIM/DMARC, hops) | **Working** | `engines/email_forensics.py` |
| Live threat feed + globe | **Working, real data** (OffSeq Mirage attacks on the globe, URLhaus malware links) | `engines/live_attacks.py`, `engines/threat_feed.py` |
| Breach Monitor (XposedOrNot) | **Working** | `routers/breach.py` |
| Typosquat Watchdog | **Working** | `routers/typosquat.py` |
| CVE Pulse (NVD) | **Working** | `routers/cve.py` |
| AI Copilot | **Working online**; offline it returned canned text unlabelled → fixed on this branch |
| Personal Dashboard score | **Working, local only**; derived from browser scan history | `pages/PersonalDashboard` |
| Top-bar live metrics | **Simulated** (`Math.random`) → fixed on this branch | `TopBar/LiveStatus.jsx` |
| Scan history | **Browser localStorage only**; no backend persistence | `context/AnalysisContext.jsx` |
| Investigation workspace, case management, public API docs, extension, community network | **Not implemented** | — |

## 3. Identity to preserve

1. **Real data only.** This is the project's own strongest claim. It is now enforced: no simulated metrics remain in the UI.
2. **Independent evidence beats one opinion.** Keep the two-track model and the escalation rule.
3. **Explain, don't just warn.** Research supports this for end users (Research register R7).
4. **Free and accessible.** Every core feature must run on free tiers; paid sources stay optional.
5. **Built for under-served users first.** Analyst features should not make the "is this message a scam?" flow harder.

## 4. Where it should go [A, justified in the roadmap]

From "AI verdict with OSINT support" to **evidence-first intelligence**: every conclusion is a finding with its source, time, confidence and severity kept separate, and an honest explanation. That serves both audiences: the public gets a clearer "why", analysts get something they can verify and export (STIX 2.1). The investigation workspace and public API in the original roadmap become natural once findings are structured data.
