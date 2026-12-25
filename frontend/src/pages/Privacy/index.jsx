// Privacy and terms: what happens to what people check, what to expect, and whose work this is built on.
// Keep it true: a new outside service or anything newly stored belongs here in the same change.

import VerdictHead from "../../components/Evidence/VerdictHead";
import "../About/about.css";
import "./privacy.css";

const EMAIL = "vonamala.pranay@gmail.com";
const REPO = "https://github.com/Pranay-Kumar-02/sentinel-ai";
const Out = ({ href, children }) => <a className="ns-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

const SHORT = [
    ["No account", "Sentinel does not ask who you are. There is no advertising and no tracking."],
    ["Nothing is sold", "What you check is used to answer you, and for nothing else."],
    ["Your history is yours", "Earlier checks are kept in this browser only. Delete them in Settings at any time."],
    ["Other services help", "To check something, parts of it are sent to the services listed below."],
];
const SENT = [
    ["A message or an email", "The text goes to Sentinel’s server and from there to an AI service: OpenRouter, Groq or Cloudflare. Free AI models may keep what they receive, and some may learn from it."],
    ["A link or a domain", "Goes to VirusTotal, Google Safe Browsing, the domain registries (RDAP) and DNS. Links sent to VirusTotal can be seen by its other users. The server’s IP address goes to ipwho.is or ipapi.is, to find its country."],
    ["A picture, PDF or Word file", "Is read on Sentinel’s server and then dropped. The file itself goes nowhere else. The words and links in it are checked like a message."],
    ["An email address in Breach Monitor", "Goes to XposedOrNot. Have I Been Pwned provides the details of each breach and is not sent the address."],
    ["A password in Security Checkup", "Never leaves your device. Five characters of its fingerprint go to Pwned Passwords, which cannot tell the password from them."],
    ["Packages and repositories", "Package names go to OSV.dev. Files of a public repository are fetched from GitHub by your browser and checked on Sentinel’s server."],
    ["A question to the Copilot", "Goes to the same AI services as a message."],
    ["Secrets and incidents", "Secret Scanner and Incident Clock work in your browser. Nothing you type there is sent."],
];
const KEPT = [
    ["On your device", "Your history, settings, watch list and learning progress. In the phone app also the pages it needs to open offline. Something you share to the app is kept until the page has read it."],
    ["On the server", "There is no database. Answers stay in its memory for up to 24 hours, so that the same question is quick, and are gone at every restart."],
    ["In technical logs", "The hosting companies, Render and Vercel, record the time, page address and IP address of requests for a limited time. Domain names you search in the look-alike and certificate tools, and words you search in Exploited Vulnerabilities, are part of that address. Messages, files, links and email addresses are not."],
];
const TERMS = [
    ["Free, as it is", "Sentinel comes without any warranty. It can be wrong, slow or unavailable, and it can change or stop."],
    ["A second opinion", "“Safe” means that nothing known was found. It is not a promise, and not legal, financial or professional advice. You decide what to do."],
    ["Check only what you may", "Do not send other people’s private data, company secrets or anything you have no right to share. Do not use Sentinel to attack or annoy anyone, or to overload it or the services it asks."],
    ["Not for sale", "Several sources below allow only non-commercial use. This website is therefore a free, non-commercial project. The source code itself may be used under its licence."],
    ["Lost money?", "If it was a scam in India, call 1930 or go to cybercrime.gov.in at once. Sentinel cannot report it for you."],
];
const SOURCES = [
    ["VirusTotal", "https://docs.virustotal.com/reference/public-vs-premium-api", "Links and domains", "Non-commercial use only"],
    ["Google Safe Browsing", "https://developers.google.com/safe-browsing/terms", "Dangerous websites", "Non-commercial use only"],
    ["URLhaus, abuse.ch", "https://urlhaus.abuse.ch/", "Links that spread malware", "Fair use"],
    ["OffSeq Mirage", "https://mirage.offseq.com", "Attacks on decoy servers", "CC BY 4.0"],
    ["Have I Been Pwned", "https://haveibeenpwned.com/API/v3", "Breach details and leaked passwords", "CC BY 4.0"],
    ["XposedOrNot", "https://xposedornot.com", "Breaches of an address", "Personal, low-volume use"],
    ["ipwho.is and ipapi.is", "https://ipwhois.io/documentation", "Place of an IP address", "Free plans"],
    ["The Tor Project", "https://check.torproject.org", "Addresses of Tor exits", "Public list"],
    ["OSV.dev", "https://osv.dev", "Flaws in packages", "Open licences per entry"],
    ["NVD, CISA KEV, EPSS", "https://nvd.nist.gov/developers/terms-of-use", "Flaws and how much they are used", "This product uses the NVD API but is not endorsed or certified by the NVD"],
    ["MITRE ATT&CK", "https://attack.mitre.org/resources/legal-and-branding/terms-of-use/", "Names of attack methods", "© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation"],
    ["crt.sh and RDAP", "https://crt.sh", "Certificates and registrations", "Public services"],
    ["NASA, Terrain Tiles, Yale Bright Star Catalogue", `${REPO}/blob/main/frontend/src/assets/earth/README.md`, "The Earth and the stars", "Free to use with credit, see the link"],
    ["Poly Haven", "https://polyhaven.com/license", "Light of the 3D scenes", "CC0"],
];

const List = ({ rows }) => <dl className="about-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export default function Privacy() {
    return (
        <>
            <VerdictHead scale={false} title="Privacy and terms">
                <p>What happens to the things you check, what you can expect, and whose work Sentinel is built on.</p>
                <p className="ns-quiet">Last changed on 25 December 2026. Sentinel AI is made and run by Pranay Kumar Vonamala, Hyderabad, India.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <section><h2>In short</h2><List rows={SHORT} /></section>
                    <section><h2>What is kept, and where</h2><List rows={KEPT} /></section>
                </div>
                <section>
                    <h2>What is sent to whom</h2>
                    <p className="ns-quiet look-hint">Remove names, account numbers and codes from a message before you check it. Sentinel does not need them.</p>
                    <List rows={SENT} />
                </section>
                <div className="ns-two">
                    <section><h2>Terms of use</h2><List rows={TERMS} /></section>
                    <section>
                        <h2>Rights and licences</h2>
                        <dl className="about-list">
                            <div><dt>Sentinel’s code</dt><dd>© 2026 Pranay Kumar Vonamala. Open source under the <Out href={`${REPO}/blob/main/LICENSE`}>MIT licence</Out>.</dd></div>
                            <div><dt>Software inside</dt><dd>The libraries and fonts in this website have <Out href="/licenses.md">their own licences</Out>. The server also uses PyMuPDF, which is under the AGPL 3.0. The complete source code of the server is <Out href={REPO}>on GitHub</Out>.</dd></div>
                            <div><dt>Names and logos</dt><dd>All product and company names belong to their owners. Sentinel AI is not connected with or endorsed by any of them.</dd></div>
                            <div><dt>Safe Browsing</dt><dd>Google works to provide the most accurate and up-to-date information about unsafe web resources. However, Google cannot guarantee that its information is comprehensive and error-free: some risky sites may not be identified, and some safe sites may be identified in error.</dd></div>
                            <div><dt>Questions</dt><dd>Ask about your data, report a mistake or ask for something to be removed: <a className="ns-link" href={`mailto:${EMAIL}`}>{EMAIL}</a>. Report security problems <Out href={`${REPO}/blob/main/SECURITY.md`}>this way</Out>.</dd></div>
                        </dl>
                    </section>
                </div>
                <section>
                    <h2>Sources and their terms</h2>
                    <div className="terms-table" tabIndex="0" role="region" aria-label="Sources and their terms">
                        <table>
                            <thead><tr><th scope="col">Source</th><th scope="col">Used for</th><th scope="col">Terms</th></tr></thead>
                            <tbody>{SOURCES.map(([name, href, use, terms]) => <tr key={name}><th scope="row"><Out href={href}>{name}</Out></th><td>{use}</td><td>{terms}</td></tr>)}</tbody>
                        </table>
                    </div>
                </section>
            </div>
        </>
    );
}
