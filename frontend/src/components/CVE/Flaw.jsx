// One vulnerability: a row that opens into its full record on the lit surface.

import { useState } from "react";
import { pctFloor } from "../../utils/cvePriority";
import { dayText } from "../../utils/domainReport";
import { utcTime } from "../../utils/watch";
import PriorityBlock from "./PriorityBlock";
import "./cve.css";

const word = (s) => (s ? s.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null);
const https = (url) => (/^https?:\/\//.test(url ?? "") ? url : null);

function Facts({ title, rows }) {
    const seen = rows.filter(([, v]) => v);
    if (seen.length === 0) return null;
    return <section><h4>{title}</h4><dl className="flaw-facts">{seen.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>;
}

export function FlawRecord({ cve }) {
    const v = cve.cvss ?? {};
    const software = [...new Set((cve.affected_software ?? []).map((s) => `${s.vendor} ${s.product}${s.version && s.version !== "*" ? ` ${s.version}` : ""}`.replaceAll("_", " ")))];
    const links = (cve.references ?? []).filter((r) => https(r.url));
    return (
        <div className="ns-lit flaw-record">
            {cve.description && <p className="flaw-text">{cve.description}</p>}
            {cve.source_note && <p>{cve.source_note}. Search for {cve.id} to load it.</p>}
            <PriorityBlock priority={cve.priority} />
            <div className="flaw-cols">
                <Facts title={`How it is attacked${v.version ? ` (CVSS ${v.version})` : ""}`} rows={[["Reached over", word(v.attack_vector)], ["Difficulty", word(v.attack_complexity)], ["Account needed", word(v.privileges)], ["Victim must act", word(v.user_interaction)]]} />
                <Facts title="What it can harm" rows={[["Secrecy of data", word(v.confidentiality)], ["Correctness of data", word(v.integrity)], ["Staying online", word(v.availability)]]} />
                <Facts title="Record" rows={[["Status at NVD", cve.status], ["Weakness", [...new Set(cve.cwes)].join(", ")], ["Score given by", v.scored_by], ["Last changed", utcTime(cve.last_modified) ? dayText(utcTime(cve.last_modified)) : null]]} />
            </div>
            {software.length > 0 && <section><h4>Software named in the record</h4><p>{software.slice(0, 12).join(", ")}{software.length > 12 ? ` and ${software.length - 12} more` : ""}</p></section>}
            <section>
                <h4>Read more</h4>
                <ul className="flaw-links">
                    <li><a className="ns-link" href={https(cve.url) ?? `https://nvd.nist.gov/vuln/detail/${cve.id}`} target="_blank" rel="noopener noreferrer">NVD record of {cve.id}</a></li>
                    {links.slice(0, 5).map((r) => <li key={r.url}><a className="ns-link" href={r.url} target="_blank" rel="noopener noreferrer">{r.url}</a></li>)}
                </ul>
            </section>
        </div>
    );
}

/** `cve.where` names the package a flaw sits in; `Record` shows another kind of record. */
export default function Flaw({ cve, startOpen = false, Record = FlawRecord }) {
    const [open, setOpen] = useState(startOpen);
    const t = utcTime(cve.published);
    const { kev, epss, reasons } = cve.priority ?? {};
    const scored = typeof cve.score === "number" && cve.score > 0;
    return (
        <li className="flaw" id={cve.key ?? cve.id} data-open={open}>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
                <span className="flaw-score"><b>{scored ? cve.score.toFixed(1) : "–"}</b><span>{scored ? word(cve.severity) : "No score"}</span></span>
                <span className="flaw-name"><b>{kev?.name ?? cve.id}</b>{kev?.name && <span>{cve.id}</span>}{cve.where && <span className="flaw-where">{cve.where}</span>}</span>
                <span className="flaw-more">{cve.description ?? reasons?.[0]?.text}</span>
                <span className="flaw-meta"><span>{epss ? `${pctFloor(epss.score)} chance of attack` : "No attack forecast"}</span>{t !== null && <span>Published {dayText(t)}</span>}</span>
            </button>
            {open && <Record cve={cve} />}
        </li>
    );
}
