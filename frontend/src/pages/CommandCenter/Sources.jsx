// The ten outside sources, each with what it last said and the tool that asks it.
// Five report here on their own; the others are asked only when something is checked.

import { useSyncExternalStore } from "react";
import PageLink from "../../components/Shell/PageLink";
import { getSources, sourceRows, subscribeSources } from "../../utils/sources";

const SOURCES = [
    ["CISA KEV", "Flaws attackers are known to use", "/cve"],
    ["NVD", "Every published software flaw", "/cve"],
    ["EPSS", "How likely a flaw is to be attacked", "/cve"],
    ["URLhaus", "Links that serve malware", "/intelligence"],
    ["OSV.dev", "Vulnerable open source packages", "/deps", "asked when you check a project"],
    ["crt.sh", "Certificates issued to look-alike names", "/ctwatch", "asked when you check a name"],
    ["RDAP", "Who registered a domain, and when", "/osint", "asked when you check a domain"],
    ["VirusTotal", "What antivirus engines say", "/scanner"],
    ["Safe Browsing", "Pages Google warns about", "/scanner"],
    ["Have I Been Pwned", "Breaches that include an email", "/breach", "asked when you check an email"],
];

export default function Sources({ recent, feed, error, onNavigate }) {
    const sources = useSyncExternalStore(subscribeSources, getSources);
    const said = Object.fromEntries(sourceRows({ alive: null, feed, feedError: error, sources }).map(([name, words, on]) => [name, [words, on]]));
    const known = recent.cves.length > 0;
    said.NVD = [known ? "answered" : recent.status === "loading" ? "checking" : "no answer", known];
    return (
        <ul className="d2-lit">
            {SOURCES.map(([name, what, to, when]) => {
                const [words, on] = when ? [when, false] : said[name];
                return (
                    <li key={name} data-on={on}>
                        <PageLink to={to} onNavigate={onNavigate}>
                            <b>{name}</b>
                            <span>{what}<small><i className="ns-dot" data-on={on} aria-hidden="true" />{words}</small></span>
                        </PageLink>
                    </li>
                );
            })}
        </ul>
    );
}
