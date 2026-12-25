// The answer for one domain or address: how old it is, what it runs on, what
// was checked, and every finding.

import { useMemo } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import { FindingList } from "../../components/Evidence/EvidencePair";
import GoogleAdvisory from "../../components/Evidence/GoogleAdvisory";
import ExportPanel from "../../components/Export/ExportPanel";
import Steps from "../../components/Lookup/Steps";
import { domainCase } from "../../utils/caseReport";
import { plainFlag, registrationLife, runsOn, sourceChecks } from "../../utils/domainReport";
import { formatRegistrar, formatSafeBrowsing } from "../../utils/formatters";
import { isIpAddress } from "../../utils/helpers";
import { nextSteps } from "../../utils/scanReport";
import { formatRetrieved } from "../../utils/time";
import RegistrationLife from "./RegistrationLife";

const sentence = (s) => s[0].toUpperCase() + s.slice(1);

function Facts({ rows }) {
    return <dl className="look-facts">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function RunsOn({ name, on }) {
    const branch = (k, v) => v && <div><dt>{k}</dt><dd>{v}</dd></div>;
    return (
        <section>
            <h2>What it runs on</h2>
            {!on.ip && on.servers.length === 0 ? <p className="ns-quiet dom-none">No address or name server came back for it.</p> : (
                <div className="dom-map">
                    <p className="dom-name">{name}</p>
                    <dl>
                        {branch("Address", on.ip !== name && on.ip)}
                        {branch("Hosted by", on.host)}
                        {branch("Location of the address", on.place)}
                        {branch("Name servers", on.servers.length > 0 && on.servers.map((s) => <span key={s}>{s}</span>))}
                    </dl>
                </div>
            )}
        </section>
    );
}

function VirusTotal({ vt }) {
    if (!vt || vt.error) return null;
    return (
        <section>
            <h2>VirusTotal</h2>
            {vt.verdict === "PENDING"
                ? <p className="ns-quiet dom-none">{vt.note ?? "The scan has not finished. This is not a clean result."}</p>
                : <Facts rows={[["Flagged as malicious", `${vt.malicious ?? 0} of ${vt.total_engines} engines`], ["Suspicious", String(vt.suspicious ?? 0)], ["Harmless", String(vt.harmless ?? 0)], ["No opinion", String(vt.undetected ?? 0)], ["VirusTotal rating", sentence(String(vt.verdict ?? "not given").toLowerCase())]]} />}
        </section>
    );
}

export default function DomainReport({ result }) {
    const name = result.domain ?? result.url_analyzed;
    const life = registrationLife(result);
    const on = runsOn(result);
    const whois = result.whois ?? {};
    const report = useMemo(() => domainCase(result), [result]);
    const findings = result.findings ?? [];
    const steps = nextSteps(result);
    const typo = result.typosquatting ?? {};
    const sb = result.safe_browsing ?? {};
    const flags = (result.risk_flags ?? []).filter((f) => !/unavailable checks/i.test(f)).map(plainFlag);
    const more = [
        ["Address checked", result.url_analyzed !== name && result.url_analyzed],
        ["Registrar", whois.registrar && formatRegistrar(whois.registrar)],
        ["Registered in", whois.country !== "Unknown" && whois.country],
        ["Registry locks", Array.isArray(whois.status) && whois.status.map((s) => sentence(String(s))).join(", ")],
        ["Kind of network", on.kind.join(", ")],
        ["Organisation", on.org],
        ["Network", on.network],
        ["Approximate position", on.near],
        ["Time zone", on.timezone],
        ["Safe Browsing", !sb.error && sb.is_dangerous !== undefined && formatSafeBrowsing(sb)],
        ["Look-alike check", typo.is_typosquatting ? `${typo.technique} (${typo.matched_brand})` : typo.is_typosquatting === false && "No match with a known brand. This alone does not show it is safe."],
    ].filter(([, v]) => v);

    return (
        <div className="ns-work">
            {life
                ? <RegistrationLife life={life} registrar={formatRegistrar(whois.registrar)} />
                : (
                    <section className="look-partial">
                        <h2>{isIpAddress(name) ? "An address has no registration date" : "Its age is unknown"}</h2>
                        <p>{isIpAddress(name) ? "Only domain names are registered for a period. The network that holds this address is below." : "No registration record came back. Some endings do not publish one, and an unregistered name has none."}</p>
                    </section>
                )}

            <div className="ns-two">
                <RunsOn name={name} on={on} />
                <div>
                    <CheckRuns title="What was checked" rows={sourceChecks(result)} />
                    <p className="ns-quiet look-hint">{result.cached ? "Saved answer from " : "Checked "}{formatRetrieved(result.retrieved_at)}.</p>
                </div>
            </div>

            <div className="ns-two">
                <section>
                    <h2>{findings.length ? "Warning signs" : "No warning signs from the checks that ran"}</h2>
                    {findings.length > 0
                        ? <div className="dom-find"><FindingList findings={findings} /></div>
                        : <p className="ns-quiet dom-none">{result.checks_unavailable?.length ? `These could not run: ${result.checks_unavailable.join(", ")}. This is not proof that it is safe.` : "This is not proof that it is safe."}</p>}
                    <GoogleAdvisory show={sb.is_dangerous} />
                </section>
                <div className="dom-side">
                    <section>
                        <h2>Risk score: {result.risk_score ?? 0} of 100</h2>
                        <p className="ns-quiet dom-none">{flags.length ? `Counted: ${flags.join("; ")}.` : "Nothing added to the score."}</p>
                        {on.kind.includes("Hosting company") && flags.some((f) => /hosting/i.test(f)) && <p className="ns-quiet">Most websites run at a hosting company, so that part means little by itself.</p>}
                    </section>
                    {steps.length > 0 && <Steps items={steps} />}
                </div>
            </div>

            <VirusTotal vt={result.virustotal} />

            {more.length > 0 && (
                <section>
                    <h2>More from the records</h2>
                    <Facts rows={more} />
                </section>
            )}

            <ExportPanel report={report} raw={result} kind="domain" />
        </div>
    );
}
