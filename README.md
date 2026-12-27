<div align="center">

# Sentinel AI

**Look under the surface before you click.**

Check a suspicious message, link, email, file, command or repository, and see the evidence behind the answer.

[Open the live site](https://sentinel-ai-two-beryl.vercel.app) &nbsp;|&nbsp; [Features](#features) &nbsp;|&nbsp; [How it works](#how-it-works) &nbsp;|&nbsp; [Measured results](#measured-results) &nbsp;|&nbsp; [Getting started](#getting-started)

[![CI](https://github.com/Pranay-Kumar-02/sentinel-ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Pranay-Kumar-02/sentinel-ai/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2dd4bf.svg)](LICENSE)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](backend)
[![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](frontend)

<a href="https://sentinel-ai-two-beryl.vercel.app"><img src="docs/readme/home.webp" alt="Sentinel AI home page: the Earth behind a shield of hexagons, with a field to paste anything to check" width="100%"></a>

</div>

## Why it exists

Most people meet an attack alone: a bank message on the phone, a QR code on a parking meter, a "paste this to prove you are human" page. The tools that could help are often built for security teams, or answer with one word and no reason.

Sentinel AI brings the checks an analyst would make into one place, free and without an account. It says what it found, where it found it, how sure it is, and what it could not check.

## What makes it different

| Principle | What it means here |
|:--|:--|
| **Evidence, not only a verdict** | The exact words, lines or settings are marked. Each finding has a confidence, a next step and a note on what could be wrong about it. |
| **AI never has the only say** | Written rules and public records are checked next to the AI. If the AI says "safe" but the rules found a scam sign, a second model is asked. |
| **Missing is not clean** | A source that did not answer is named, and the confidence of a domain check drops. Without the AI, the rules never answer "safe". |
| **Real data** | Every ray on the live globe is a recorded attack on a decoy server. Nothing is simulated. |
| **Accuracy you can check** | Detectors are tested on data they had not seen, and the [results](docs/eval) are published, misses included. |
| **Private where it matters most** | Secret Scanner and Incident Clock run fully in your browser. There is no tracking and no database. |

## Features

20 tools in four groups. The pictures are from the live site, with made-up samples where something dangerous is shown.

### Analyse: is this safe?

| Tool | What it tells you |
|:--|:--|
| [Threat Scanner](https://sentinel-ai-two-beryl.vercel.app/scanner) | Scam signs, sender tricks and dangerous links in a message, with MITRE ATT&CK techniques |
| [Email Analyzer](https://sentinel-ai-two-beryl.vercel.app/email) | Whether SPF, DKIM and DMARC pass, the route the email took, and where a reply would really go |
| [Forensics Lab](https://sentinel-ai-two-beryl.vercel.app/forensics) | Text in screenshots, PDFs and Word files, and what the file can do: macros, scripts, hidden attachments |
| [QR Safe Scanner](https://sentinel-ai-two-beryl.vercel.app/qrscanner) | Where a code leads, before your phone opens it |
| [Command Check](https://sentinel-ai-two-beryl.vercel.app/cmdcheck) | What a command would do if you pasted it. Hidden parts are decoded, nothing is run |
| [Is This Safe?](https://sentinel-ai-two-beryl.vercel.app/easy) | The same check in plain words and large type, read aloud if you like |

<table>
<tr>
<td width="50%"><img src="docs/readme/scanner.webp" alt="Threat Scanner marks the words of a fake bank message and explains each one"><br><sub><b>Threat Scanner</b> ties every reason to the words that caused it</sub></td>
<td width="50%"><img src="docs/readme/email.webp" alt="Email Analyzer shows that a message failed DMARC for paypal.com and the server it came through"><br><sub><b>Email Analyzer</b> tests the sender, not the display name</sub></td>
</tr>
<tr>
<td><img src="docs/readme/forensics.webp" alt="Forensics Lab reads the text of a screenshot of a fake bank alert"><br><sub><b>Forensics Lab</b> reads the scam inside a screenshot</sub></td>
<td><img src="docs/readme/command-check.webp" alt="Command Check explains a PowerShell command that hides its window and downloads code"><br><sub><b>Command Check</b> explains a fake "I am not a robot" command</sub></td>
</tr>
</table>

### Recon: who is behind it?

| Tool | What it tells you |
|:--|:--|
| [OSINT Recon](https://sentinel-ai-two-beryl.vercel.app/osint) | Who registered a domain, how old it is, where it is hosted and which warnings exist |
| [Look-alike Domains](https://sentinel-ai-two-beryl.vercel.app/typosquat) | Misspellings and variations of your domain that are in use |
| [Certificate Watch](https://sentinel-ai-two-beryl.vercel.app/ctwatch) | HTTPS certificates issued to names that contain yours, with your own domains set apart |
| [Breach Monitor](https://sentinel-ai-two-beryl.vercel.app/breach) | Which known data breaches include an email address, and what each one exposed |

<table>
<tr>
<td width="50%"><img src="docs/readme/osint.webp" alt="OSINT Recon shows the registration history of github.com and that all five checks ran"><br><sub><b>OSINT Recon</b> says how many of its checks really ran</sub></td>
<td width="50%"><img src="docs/readme/look-alikes.webp" alt="Look-alike Domains lists names close to example.com with the changed letters marked"><br><sub><b>Look-alike Domains</b> marks what was changed in each name</sub></td>
</tr>
</table>

### Exposure: what should I fix first?

| Tool | What it tells you |
|:--|:--|
| [Live Threats](https://sentinel-ai-two-beryl.vercel.app/intelligence) | Attacks as they are recorded, on a 3D globe, and malware links reported in the last days |
| [CVE Pulse](https://sentinel-ai-two-beryl.vercel.app/cve) | Which software flaws attackers use now, ranked with CISA KEV, EPSS and CVSS |
| [Repo Check](https://sentinel-ai-two-beryl.vercel.app/repo) | What a repository would start on your computer when you open it. Also a [GitHub Action](repo-check) for pull requests |
| [Dependency Risk](https://sentinel-ai-two-beryl.vercel.app/deps) | Vulnerable or malicious packages in an SBOM, a lock file or a Trivy or Grype report, and the upgrade that fixes them |
| [Workflow Audit](https://sentinel-ai-two-beryl.vercel.app/workflows) | GitHub Actions settings that let a stranger run code or read your secrets |
| [Secret Scanner](https://sentinel-ai-two-beryl.vercel.app/secrets) | Passwords, API keys and private keys in text, files or a public repository, and how to revoke them |

<img src="docs/readme/live-threats.webp" alt="Live Threats: a globe with rays from the countries attacks come from to the countries they hit" width="100%">

<sub><b>Live Threats</b>, 27 December 2026. Attack data: <a href="https://mirage.offseq.com">OffSeq Mirage</a>, CC BY 4.0. The view runs 45 seconds behind.</sub>

<table>
<tr>
<td width="50%"><img src="docs/readme/cve.webp" alt="CVE Pulse ranks Log4j flaws by severity and by how likely an attack is"><br><sub><b>CVE Pulse</b> puts flaws used in attacks on top</sub></td>
<td width="50%"><img src="docs/readme/repo-check.webp" alt="Repo Check shows settings of a made-up project that start a hidden script"><br><sub><b>Repo Check</b> finds what starts by itself</sub></td>
</tr>
<tr>
<td><img src="docs/readme/dependencies.webp" alt="Dependency Risk lists three packages with the version that fixes the urgent flaws"><br><sub><b>Dependency Risk</b> names the smallest useful upgrade</sub></td>
<td><img src="docs/readme/secrets.webp" alt="Secret Scanner removes three made-up secrets from a settings file"><br><sub><b>Secret Scanner</b> never sends your text anywhere</sub></td>
</tr>
</table>

### Records: what do I do now?

| Tool | What it tells you |
|:--|:--|
| [Incident Clock](https://sentinel-ai-two-beryl.vercel.app/incident) | Which of eight reporting rules in the EU, UK, India and US fit, whom to tell, by when, with a first draft. Not legal advice |
| [Scan History](https://sentinel-ai-two-beryl.vercel.app/history) | Every check made in this browser, by day |
| [Personal Dashboard](https://sentinel-ai-two-beryl.vercel.app/dashboard) | Whether a password has leaked, and how this browser is set up |
| [Sentinel Score](https://sentinel-ai-two-beryl.vercel.app/score) | A number from your checks, with every point explained |

<table>
<tr>
<td width="50%"><img src="docs/readme/incident-clock.webp" alt="Incident Clock counts down six hours to the report to CERT-In"><br><sub><b>Incident Clock</b> counts down to each legal deadline</sub></td>
<td width="50%"><img src="docs/readme/phone.webp" alt="Three phone screens: the home page, the plain check and its answer"><br><sub><b>On the phone</b>, installed from the website</sub></td>
</tr>
</table>

**Everywhere in the app:** an AI Copilot that explains a finding, reports as PDF or STIX 2.1 (for MISP and OpenCTI), one search field for everything, and an [installable phone app](https://sentinel-ai-two-beryl.vercel.app/app). On Android you can share a message straight to it.

## How it works

```mermaid
flowchart LR
    IN["Message, link,<br/>email or file"] --> RULES["Own rules<br/>scam scripts, sender,<br/>file contents"]
    IN --> AI["AI model<br/>reads the meaning"]
    IN --> REC["Public records<br/>VirusTotal, Safe Browsing,<br/>RDAP, DNS"]
    RULES -- "signs found" --> AI
    RULES --> V["One verdict"]
    AI --> V
    REC --> V
    V --> OUT["Marked evidence,<br/>confidence, next step"]
```

1. **Read.** Links, addresses and text are taken out of the input. Files are read as data and never run.
2. **Check from three sides.** Rules look for known tricks, the AI judges the meaning, and public records are asked about the links.
3. **Decide.** The AI reads the message with the rules' findings in front of it. A worse result from the public records raises the verdict and never lowers it.
4. **Guard the AI.** Text caught giving orders to the AI is never rated "safe". Attack techniques the AI names are kept only if MITRE lists them.
5. **Keep working.** If no AI provider answers, the rules decide alone and the page says so.

The code and repository tools do not use the AI for their findings, so the same input is always judged by the same rules. More in the [architecture notes](docs/SENTINEL_AI_ARCHITECTURE.md).

## Measured results

Each number links to its data, method and limits.

| Detector | Tested on | Result |
|:--|:--|:--|
| [Look-alike Domains](docs/eval/lookalike-heldout.md) | 1,111 phishing domains with a tracked brand name; 100,000 popular sites | 93.7% found, 0.09% false alarms |
| [Secret Scanner](docs/eval/secretscan-heldout.md) | 168 public repositories (CredData) | 64.8% found at 83.0% precision; detect-secrets 1.5.0: 30.4% at 58.7% |
| [Scam rules, without AI](docs/eval/scam-india-heldout.md) | 141 Indian scam messages checked by hand; 257 real bank alerts | 79.4% found; no alert flagged, but 8 of 135 other genuine messages |
| [Repo Check](docs/eval/repocheck.md) | 129 clean public repositories | 1 wrongly called dangerous |
| [CVE priority](docs/eval/cve_priority.md) | 145 flaws later confirmed as exploited by CISA | 60.7% ranked urgent before CISA listed them, while flagging 12.8% of all flaws |

What this does not show: the accuracy of the AI answers on the live site has not been measured, and older English scam messages are caught less often ([56 to 58%](docs/eval/scam-heldout-links.md)). "Safe" means that nothing known was found. It is not a promise.

## Privacy

There is no account, no advertising and no database. Your history stays in your browser. To check a message, its text goes to a free AI provider, which may keep it, so remove names, account numbers and codes first. Links sent to VirusTotal can be seen by its other users. The [privacy page](https://sentinel-ai-two-beryl.vercel.app/privacy) lists what goes where.

## Technology

| Part | Built with |
|:--|:--|
| Website | React 19, Vite, Three.js, GSAP, Lenis, plain CSS |
| Server | Python 3.12, FastAPI, httpx; Tesseract, OpenCV, PyMuPDF and python-docx for files |
| AI | Open-weight models on the free plans of Groq, Cloudflare Workers AI and OpenRouter |
| Data | VirusTotal, Google Safe Browsing, URLhaus, OffSeq Mirage, NVD, CISA KEV, EPSS, OSV.dev, crt.sh, RDAP, XposedOrNot, Have I Been Pwned |
| Quality | More than 1,100 automated tests, dependency audits on every pull request, and a [check of the live site](scripts/smoke_live.py) after each deploy |

The 3D home page is described in [HOME_PROTECTED_PLANET.md](docs/HOME_PROTECTED_PLANET.md).

## Getting started

You need Python 3.12 and Node.js 22. Reading text in pictures also needs [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html).

**1. Server**

```bash
git clone https://github.com/Pranay-Kumar-02/sentinel-ai.git
cd sentinel-ai/backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # then replace or empty the sample keys
python -m uvicorn main:app --reload
```

It runs at `http://localhost:8000`, with the API documentation at `/docs`.

**2. Website**, in a second terminal

```bash
cd sentinel-ai/frontend
npm install
npm run dev
```

**3. Keys.** All of them are free, and none is needed to start. A check without its key is shown as not run.

| Key in `backend/.env` | Used for |
|:--|:--|
| `GROQ_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` with `CLOUDFLARE_API_TOKEN`, or `OPENROUTER_API_KEY` | AI answers. One provider is enough; with more, the next one steps in |
| `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_KEY` | Link and domain checks |
| `URLHAUS_AUTH_KEY` | Malware links in Live Threats |

**Tests** never call a real service and need no keys:

```bash
cd backend && pip install -r requirements-dev.txt && pytest
cd frontend && npm test
```

## Project

- **Next:** a server side for saved investigations, with alerts when a watched domain or package turns bad. See the [roadmap](docs/SENTINEL_AI_INNOVATION_ROADMAP.md) and [what was built and checked](docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md).
- **Contribute:** issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md).
- **Report a security problem:** [SECURITY.md](SECURITY.md).
- **License:** [MIT](LICENSE). PyMuPDF is under the AGPL 3.0 and some data sources allow non-commercial use only, so read the [third-party notices](THIRD_PARTY_NOTICES.md) before you run a public copy.

Made by **Pranay Kumar Vonamala**, B.Tech Computer Science, VIT Vellore. [About the developer](https://sentinel-ai-two-beryl.vercel.app/developer) | [GitHub](https://github.com/Pranay-Kumar-02)
