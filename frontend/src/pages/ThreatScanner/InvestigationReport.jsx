// The result: the checked text beside its findings, then what to do, what ran,
// and everything else the server returned.

import { useEffect, useMemo, useState } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import EvidencePair from "../../components/Evidence/EvidencePair";
import ExportPanel from "../../components/Export/ExportPanel";
import Steps from "../../components/Lookup/Steps";
import { analysisMode } from "../../utils/analysisMode";
import { scanCase } from "../../utils/caseReport";
import { plainFlag } from "../../utils/domainReport";
import { formatDomainAge, formatSafeBrowsing, formatVirusTotalResult } from "../../utils/formatters";
import { reportView } from "../../utils/reportView";
import { calculateRiskScore, normalizeVerdict } from "../../utils/riskCalculator";
import { allFindings, checkRows, checkedText, linkChecks, whatToDo } from "../../utils/scanReport";
import { sha256 } from "../../utils/stix";
import AIReasoning from "./AIReasoning";
import EmailDetails, { EmailProof } from "./EmailDetails";
import FileFacts from "./FileFacts";
import GoogleAdvisory from "../../components/Evidence/GoogleAdvisory";
import FilePicture from "./FilePicture";
import IOCDisplay from "./IOCDisplay";
import MitreMatrix from "./MitreMatrix";

const count = (n, one) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

function LinkCheck({ check }) {
    const geo = check.ip_geolocation ?? {};
    const flagged = check.typosquatting?.is_typosquatting ?? check.typosquatting?.detected;
    const rows = [
        ["Address", check.ip],
        ["VirusTotal", check.virustotal?.error ? null : formatVirusTotalResult(check.virustotal)],
        ["Safe Browsing", check.safe_browsing?.error ? null : formatSafeBrowsing(check.safe_browsing)],
        ["Domain age", check.domain_age?.age_text ?? (check.domain_age?.age_days != null ? formatDomainAge(check.domain_age.age_days) : null)],
        ["Registrar", typeof check.whois?.registrar === "string" ? check.whois.registrar : null],
        ["Server is in", [geo.city, geo.country].filter(Boolean).join(", ")],
        ["Hosted by", geo.isp],
        ["Look-alike", flagged ? `Yes, of ${check.typosquatting.matched_brand ?? "a known brand"}` : flagged === false ? "No match" : null],
        ["Risk", `${check.risk_score ?? 0} of 100`],
        ["Confidence", check.confidence !== undefined ? `${check.confidence}%` : null],
        ["Could not run", check.checks_unavailable?.join(", ")],
    ].filter(([, v]) => v);
    const flags = (check.risk_flags ?? []).filter((f) => !/unavailable checks/i.test(f));
    return (
        <div className="scan-link">
            <h3>{check.domain ?? check.url_analyzed}</h3>
            <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {flags.length > 0 && <p className="ns-quiet">Counted toward the risk: {flags.map(plainFlag).join("; ")}.</p>}
            <GoogleAdvisory show={check.safe_browsing?.is_dangerous} />
        </div>
    );
}

const PART = {
    urgency: "Pressure in the wording", brand: "Brand names used", verdict: "Verdict", urls: "Links in the text", osint: "Link checks",
    virusTotal: "VirusTotal", safeBrowsing: "Safe Browsing", typosquatting: "Look-alike domain", domainAge: "New domain", infrastructure: "Hosting or proxy",
};

function Risk({ result }) {
    const { total, components } = calculateRiskScore(result);
    const parts = Object.entries(components).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const max = parts[0]?.[1] ?? 1;
    const low = total < 40 && ["DANGEROUS", "CRITICAL"].includes(normalizeVerdict(reportView(result).verdict));
    return (
        <section>
            <h2>Risk score: {total} of 100</h2>
            {parts.length === 0
                ? <p className="ns-quiet">Nothing added to the score.</p>
                : <dl className="scan-bars">{parts.map(([id, n]) => <div key={id}><dt>{PART[id] ?? id}</dt><dd><i style={{ width: `${(n / max) * 100}%` }} aria-hidden="true" />{n}</dd></div>)}</dl>}
            {low && <p className="ns-quiet scan-notice">The score only adds up the signals listed here. The verdict also weighs what the AI model or a source reported, so it can be higher.</p>}
        </section>
    );
}

/** The file's fingerprint, so that others can look the same file up. The file stays on this computer. */
function useFingerprint(file) {
    const [mark, setMark] = useState({});
    useEffect(() => {
        let on = true;
        if (file instanceof File) sha256(file).then((value) => on && setMark({ file, value }), () => {});
        return () => { on = false; };
    }, [file]);
    return mark.file === file ? mark.value : null;
}

export default function InvestigationReport({ result, input, label, file: original = null }) {
    const view = reportView(result);
    const findings = allFindings(result);
    const links = linkChecks(result);
    const { notice } = analysisMode(result);
    const text = checkedText(result, input);
    const file = result.forensics;
    const linkOnly = links[0] === result;
    const email = result.email_forensics;
    const hash = useFingerprint(original);
    const report = useMemo(() => scanCase(result, { input, label, sha256: hash }), [result, input, label, hash]);
    const steps = whatToDo(result);

    return (
        <div className="ns-work">
            {email && <EmailDetails email={email} />}
            <EvidencePair
                text={text}
                label={file?.filename ?? label}
                note={[text && count(text.length, "character"), view.urls.length > 0 && count(view.urls.length, "link"), file?.page_count && count(file.page_count, "page")].filter(Boolean).join(", ")}
                findings={findings}
                pre={<>{file && <FilePicture file={original} />}{!text && <p className="ns-msg">{file?.error ?? "No readable text was found in this file."}</p>}</>}
                after={file && <FileFacts file={file} />}
                empty={view.explainedByAi && normalizeVerdict(view.verdict) !== "SAFE" ? (
                    <section className="scan-none">
                        <h2>Only the AI model found something</h2>
                        <p>Sentinel's own rules matched nothing. What the model said is quoted further down. It can be wrong, so check before you act on it.</p>
                    </section>
                ) : (
                    <section className="scan-none">
                        <h2>No warning signs from the checks that ran</h2>
                        <p>{notice ? "Rules look for known scam patterns. They can flag danger, but cannot show that something is safe." : "Checks that did not run are marked below. This is not proof that it is safe."}</p>
                    </section>
                )}
            />

            <div className="ns-two">
                {steps.length > 0 ? <Steps items={steps} /> : <Risk result={result} />}
                <div>
                    <CheckRuns title="How this was checked" rows={checkRows(result)} />
                    {notice && <p className="ns-quiet scan-notice">{notice}</p>}
                </div>
            </div>

            {email && <EmailProof email={email} />}

            {links.length > 0 && (
                <section>
                    <h2>{links.length === 1 ? "The link" : `The ${links.length} links`}</h2>
                    {view.urls.length > links.length && <p className="ns-quiet scan-notice">{links.length} of {view.urls.length} links were checked. The server checks up to {email ? "two" : "three"} each time.</p>}
                    {links.map((c, i) => <LinkCheck key={i} check={c} />)}
                </section>
            )}

            {!linkOnly && (
                <div className="ns-two">
                    <section>
                        <h2>Links and addresses in it</h2>
                        <IOCDisplay result={result} />
                    </section>
                    {steps.length > 0 && <Risk result={result} />}
                </div>
            )}
            {linkOnly && steps.length > 0 && <Risk result={result} />}

            {view.explainedByAi && (
                <section className="scan-ai">
                    <h2>What the AI model said</h2>
                    <AIReasoning result={result} autoType={false} />
                </section>
            )}

            {(view.techniques.length > 0 || view.rejectedTechniques.length > 0) && (
                <section>
                    <h2>MITRE ATT&CK techniques</h2>
                    <p className="ns-quiet">
                        Suggested by the AI model. Each ID was checked against ATT&CK v{view.attackVersion}.
                        {view.rejectedTechniques.length > 0 && ` Left out because it is not in that list: ${view.rejectedTechniques.join(", ")}.`}
                    </p>
                    {view.techniques.length > 0 && <MitreMatrix detectedTechniques={view.techniques} />}
                </section>
            )}

            <ExportPanel report={report} raw={result} kind="scan" />
        </div>
    );
}
