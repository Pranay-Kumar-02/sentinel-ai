// Dependency Risk: known flaws in the packages a project uses, ranked by
// evidence of attacks, and the upgrade that clears them.

import { useMemo, useState } from "react";
import FlawList from "../../components/CVE/FlawList";
import PriorityBlock from "../../components/CVE/PriorityBlock";
import UrgencyPlot from "../../components/CVE/UrgencyPlot";
import ExportPanel from "../../components/Export/ExportPanel";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Waiting from "../../components/Lookup/Waiting";
import { ask, postJson, useTask } from "../../hooks/useLookup";
import { dependencyCase } from "../../utils/caseReport";
import { copyText } from "../../utils/clipboard";
import { TIER_ORDER, feedsLine, tierStyle } from "../../utils/cvePriority";
import { MAX_FILE_BYTES, asFlaw, planText, safeHttpsUrl, upgradePlan } from "../../utils/depsReport";
import { showFlaw } from "../../utils/showFlaw";
import "./tools.css";

const EXAMPLE = JSON.stringify({
    bomFormat: "CycloneDX", specVersion: "1.5",
    components: [
        { name: "log4j-core", version: "2.14.1", purl: "pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1" },
        { name: "django", version: "3.2.0", purl: "pkg:pypi/django@3.2.0" },
        { name: "lodash", version: "4.17.15", purl: "pkg:npm/lodash@4.17.15" },
    ],
}, null, 2);
const FORMATS = [
    ["CycloneDX or SPDX", "A software bill of materials (SBOM) in JSON"],
    ["requirements.txt", "Python packages with name==version lines"],
    ["Lock files", "npm, yarn, pnpm, poetry, uv and Cargo, with the exact versions"],
    ["Trivy or Grype", "The scanner’s own JSON report, ranked again here"],
];
const flaws = (n) => `${n} known ${n === 1 ? "flaw" : "flaws"}`;

/** The record behind one flaw in one package. */
function Advisory({ cve }) {
    const link = safeHttpsUrl(cve.url);
    return (
        <div className="ns-lit flaw-record">
            {cve.summary && <p className="flaw-text">{cve.summary}</p>}
            <dl className="flaw-facts">
                <div><dt>Installed</dt><dd>{cve.where}</dd></div>
                <div><dt>Fixed in</dt><dd>{cve.fixed_versions.length ? cve.fixed_versions.join(", ") : "No fixed version is published"}</dd></div>
                {cve.cvss.version && <div><dt>Severity score</dt><dd>CVSS {cve.cvss.version}{cve.cvss.score == null ? ". The number is not worked out for this version" : `, ${cve.cvss.score}`}</dd></div>}
                {cve.aliases.length > 0 && <div><dt>Also known as</dt><dd>{cve.aliases.join(", ")}</dd></div>}
            </dl>
            <PriorityBlock priority={cve.priority} />
            {link && <p><a className="ns-link" href={link} target="_blank" rel="noopener noreferrer">Advisory {cve.advisory}</a></p>}
        </div>
    );
}

function Plan({ plan }) {
    const [copied, setCopied] = useState("");
    return (
        <section className="ns-lit">
            <div className="ns-cap pkg-head"><h2>What to do, most urgent first</h2><span>One square for each flaw</span></div>
            <ol className="pkg-plan">
                {plan.map((p) => (
                    <li key={p.key}>
                        <div><h3>{p.name}</h3><p>{p.version}{p.ecosystem && `, ${p.ecosystem}`}</p></div>
                        <div className="pkg-flaws" role="img" aria-label={`${flaws(p.tiers.length)}: ${TIER_ORDER.map((t) => [p.tiers.filter((x) => x === t).length, t]).filter(([n]) => n).map(([n, t]) => `${n} ${tierStyle(t).label.toLowerCase()}`).join(", ")}`}>{p.tiers.map((t, i) => <i key={i} data-tier={t} />)}</div>
                        <div>{p.advice.split(" · ").map((line, i) => (i ? <p key={line}>{line}</p> : <b key={line}>{line}</b>))}</div>
                    </li>
                ))}
            </ol>
            <p className="pkg-key">
                {TIER_ORDER.map((t) => <span key={t}><i data-tier={t} />{tierStyle(t).label}</span>)}
                <button type="button" className="ns-link" onClick={async () => setCopied(await copyText(planText(plan)) ? "Copied" : "Your browser blocked copying")}>Copy as text</button>
                <span role="status">{copied}</span>
            </p>
        </section>
    );
}

const headTitle = (data) => (data.malware ? `${data.malware} ${data.malware === 1 ? "package is" : "packages are"} known malware` : data.vulnerabilities === 0 ? "No known flaws in these versions" : data.tiers.act ? `${data.tiers.act} ${data.tiers.act === 1 ? "flaw needs" : "flaws need"} a fix now` : `${flaws(data.vulnerabilities)}, none seen in attacks`);

function Result({ data, filename }) {
    const report = useMemo(() => dependencyCase(data, headTitle(data), filename), [data, filename]);
    const plan = useMemo(() => upgradePlan(data), [data]);
    const list = useMemo(() => data.items.map(asFlaw), [data]);
    return (
        <div className="ns-work">
            {plan.length > 0 && <Plan plan={plan} />}
            {list.length > 0 && (
                <section>
                    <h2>Every flaw</h2>
                    <p className="ns-quiet tool-lead">{feedsLine(data.feeds)?.replace(" · ", " and ")}.</p>
                    {list.length > 2 && <UrgencyPlot cves={list} onPick={showFlaw} />}
                    <FlawList cves={list} Record={Advisory} />
                </section>
            )}
            <section>
                <h2>How this was checked</h2>
                <ul className="tool-notes">
                    <li>Read as {data.format}. Advisories from {data.source}.</li>
                    {data.notes.map((n) => <li key={n}>{n}</li>)}
                    <li>{data.limitations}</li>
                </ul>
            </section>
            <ExportPanel report={report} raw={data} kind="dependencies" />
        </div>
    );
}

export default function DependencyRisk() {
    const { data, error, loading, startedAt, run, reset } = useTask();
    const [content, setContent] = useState("");
    const [filename, setFilename] = useState("");

    function check(text, name = filename) {
        window.scrollTo({ top: 0, behavior: "instant" });
        run((signal) => ask("/deps/analyze", { ...postJson({ content: text, filename: name }), signal }));
    }
    async function pick([file]) {
        if (file.size > MAX_FILE_BYTES) { reset("That file is larger than 5 MB. Choose a smaller list or report"); return; }
        reset();
        setContent(await file.text());
        setFilename(file.name);
    }

    if (data) {
        const act = data.tiers.act;
        const n = data.vulnerabilities;
        return (
            <>
                <VerdictHead scale={false} title={headTitle(data)}>
                    <p>{n === 0
                        ? `${data.packages_checked} ${data.packages_checked === 1 ? "package" : "packages"} checked. That covers published advisories only. It is not proof that the code is secure.`
                        : `${flaws(n)} in ${data.vulnerable_packages} of ${data.packages_checked} ${data.packages_checked === 1 ? "package" : "packages"}.${data.malware ? " Remove the malware first. It is at the top of the list." : act ? " Attackers are using the ones marked “Act now”." : ""}`}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setContent(""); setFilename(""); }}>Check another list</button></div>
                </VerdictHead>
                <Result data={data} filename={filename} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title="Looking up each package" />
                <div className="ns-work"><Waiting since={startedAt} onCancel={() => reset()}>Long lists can take 30 seconds.</Waiting></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead scale={false} title="Find the upgrade that matters most">
                <p>Hand over the list of packages your project uses. See which known flaws attackers use, and the version that fixes them.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <SourceForm
                        label={filename ? `From ${filename}` : "Package list or scanner report"} value={content} onChange={(v) => { setContent(v); setFilename(""); }} onSubmit={(v) => check(v)} onFiles={pick} picks={[{ label: "Choose a file", accept: ".json,.txt,.cdx,.spdx,.lock,.yaml" }]}
                        placeholder={"django==3.2.0\nrequests==2.19.0"} button="Check packages" error={error} sample={{ label: "Load an example", onClick: () => { setContent(EXAMPLE); setFilename("example.cdx.json"); } }}
                        hint="The list goes to Sentinel’s server, which looks up names and versions in OSV.dev. Nothing is stored."
                    />
                    <section>
                        <h2>What it can read</h2>
                        <ul className="tool-list">{FORMATS.map(([name, words]) => <li key={name}><b>{name}</b><span>{words}</span></li>)}</ul>
                        <p className="ns-quiet look-hint">Flaws are put in order with CISA’s exploited list, FIRST EPSS and CVSS, the same way as in CVE Pulse.</p>
                    </section>
                </div>
            </div>
        </>
    );
}
