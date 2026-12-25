// What each tool uses and what is planned. Names, order and paths come from the menu.

import { NAV_GROUPS } from "../../components/Sidebar/navigation";

const DETAILS = {
    "/scanner": ["Links, wording and sender tricks in a message, a link or a file, with the exact words that gave it away.", "AI model, VirusTotal, Safe Browsing, own rules"],
    "/email": ["Whether the sender passes SPF, DKIM and DMARC, and the route the email took.", "Email headers, public DNS records"],
    "/forensics": ["Text inside screenshots, PDFs and Word files, and hidden facts such as place and device.", "Text recognition, file metadata"],
    "/qrscanner": ["What a QR code contains, and where its link leads, before your phone opens it.", "VirusTotal, Safe Browsing"],
    "/cmdcheck": ["What a command would do if you pasted it into Run, PowerShell or a terminal. Hidden parts are decoded.", "Text analysis only, nothing is run"],
    "/easy": ["The same check as the scanner, in plain words and large type. It can read the answer aloud.", "Same as Threat Scanner"],
    "/osint": ["Who registered a domain, how old it is, where it is hosted and which warnings exist.", "RDAP, DNS, VirusTotal, Safe Browsing"],
    "/typosquat": ["Misspellings and variations of your domain that someone has registered.", "DNS, RDAP"],
    "/ctwatch": ["HTTPS certificates issued to names that contain yours, with your own domains set apart.", "crt.sh, DNS, RDAP"],
    "/breach": ["Which known data breaches include an email address, and what each one exposed.", "XposedOrNot, Have I Been Pwned"],
    "/intelligence": ["Malware links reported in the last days, on a map and in a list.", "URLhaus"],
    "/cve": ["Which known software flaws attackers use now, and which to patch first.", "NVD, CISA KEV, EPSS"],
    "/deps": ["Vulnerable packages in an SBOM, a lock file or a Trivy or Grype report, with the upgrade that fixes them.", "OSV.dev, CISA KEV, EPSS"],
    "/repo": ["What a repository would start on your computer when you open or install it, and whether it carries the marks of a known worm or a hijacked package.", "GitHub, OSV.dev, own rules, nothing is run"],
    "/workflows": ["GitHub Actions settings that let a stranger run code or read your secrets.", "Text analysis only, nothing is run"],
    "/secrets": ["Passwords, API keys and private keys in text, files or a public repository, and how to revoke them.", "This browser only, nothing is uploaded"],
    "/incident": ["Which laws ask you to report an incident, to whom and by when, with a countdown and a first draft.", "Laws of the EU, UK, India and US, this browser only"],
    "/history": ["Every check made in this browser, by day.", "This browser"],
    "/dashboard": ["Whether a password has leaked, and how this browser is set up.", "Pwned Passwords, this browser"],
    "/score": ["A number from your checks, with every point explained.", "This browser"],
};

/** The menu groups with what each tool answers and uses. */
export const TOOL_GROUPS = NAV_GROUPS.map((g) => ({
    id: g.id, label: g.label,
    tools: g.pages.filter((p) => DETAILS[p.path]).map((p) => ({ path: p.path, name: p.label, desc: DETAILS[p.path][0], source: DETAILS[p.path][1] })),
})).filter((g) => g.tools.length > 0);

export const LIVE_TOOLS = TOOL_GROUPS.flatMap((g) => g.tools);

export const PLANNED = [
    { name: "Dark Web Monitor", desc: "Mentions of your email, domain or brand in paste sites and breach dumps." },
    { name: "Attack Surface Map", desc: "Subdomains, open ports and services of a domain you own." },
    { name: "Email Guardian", desc: "New emails in Gmail or Outlook checked without pasting them." },
];
