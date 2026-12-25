// The report as a printed page: dark ink on white, made for paper and for "Save as PDF".
// It exists only while the print window is open. The browser draws the text itself, so every
// script (Hindi, Tamil, Arabic) comes out right and can be searched and copied.

import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { VERDICT } from "../Evidence/verdicts";
import { defangText } from "../../utils/cmdCheck";
import { packageLabel } from "../../utils/depsReport";
import "./report.css";

const LONG = 6000;
const NAME = { url: "Link", "domain-name": "Name", "ipv4-addr": "IP address", "ipv6-addr": "IP address", "email-addr": "Email address", file: "File (SHA-256)" };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

/** A PDF viewer turns addresses into links by itself, so every address is written with [.] first. */
const safe = (text) => defangText(String(text ?? ""));
const safeValue = (s) => (s.type === "url" ? safe(s.value) : s.type === "file" ? s.value : s.value.replaceAll(".", "[.]"));

function Part({ title, children }) {
    return <section><h2>{title}</h2>{children}</section>;
}

export default function ReportSheet({ report: c, onDone }) {
    const when = useMemo(() => new Date(), []);
    useEffect(() => {
        const root = document.documentElement, title = document.title;
        // The browser offers the page's title as the name of the PDF.
        document.title = `Sentinel ${c.kind} ${String(c.subject).replace(/[^\p{L}\p{M}\p{N}._-]+/gu, " ").trim().slice(0, 60)} ${when.toISOString().slice(0, 10)}`;
        root.dataset.report = "";
        const end = () => { document.title = title; delete root.dataset.report; onDone(); };
        window.addEventListener("afterprint", end, { once: true });
        const wait = setTimeout(() => window.print(), 60); // one moment for the fonts and the layout
        return () => { clearTimeout(wait); window.removeEventListener("afterprint", end); document.title = title; delete root.dataset.report; };
    }, [c, when, onDone]);

    const verdict = VERDICT[c.verdict];
    const checked = c.when && !Number.isNaN(Date.parse(c.when)) ? new Date(c.when) : null;
    const text = c.text && safe(c.text);
    return createPortal(
        <article className="report" aria-hidden="true">
            <header>
                <p><b>Sentinel</b> {c.kind} report</p>
                <p>{checked ? "Checked" : "Written"} {(checked ?? when).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC</p>
            </header>
            <div className="report-head" data-tone={c.verdict ?? undefined}>
                {verdict && <p className="report-verdict"><svg viewBox="-16 -16 32 32" aria-hidden="true"><path d={verdict.d} /></svg>{verdict.word}</p>}
                <h1>{safe(verdict ? c.title.replace(new RegExp(`^${verdict.word}\\. (?=.)`), "") : c.title)}</h1>
                <p>{safe(c.summary)}</p>
                <p className="report-subject">{safe(c.subject)}</p>
            </div>
            {c.facts.length > 0 && <dl className="report-facts">{c.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{k === "Name servers" || k === "IP address" ? v.replaceAll(".", "[.]") : safe(v)}</dd></div>)}</dl>}
            {c.steps.length > 0 && <Part title="What to do"><ol className="report-steps">{c.steps.map((s) => <li key={s}>{safe(s)}</li>)}</ol></Part>}
            {c.findings.length > 0 && (
                <Part title={c.findings.length === 1 ? "The finding" : `The ${c.findings.length} findings`}>
                    <ol className="report-findings">
                        {c.findings.map((f, i) => (
                            <li key={f.id ?? i}>
                                <h3>{safe(f.title)}</h3>
                                <p><b className="report-level" data-level={f.severity}>{cap(f.severity)} severity, {f.confidence} confidence.</b> {cap(safe(f.confidence_reason))}</p>
                                <p>{safe(f.explanation)}</p>
                                {f.entity && <p className="report-found">Found: {safe(f.entity)}</p>}
                                {f.places?.length > 0 && <p className="report-found">{f.places.join("; ")}{f.more > 0 && `; and ${f.more} more`}</p>}
                                {f.false_positive_notes && <p>Could be harmless: {safe(f.false_positive_notes)}</p>}
                                {f.source && <p className="report-source">Source: {f.source}. {f.id}</p>}
                            </li>
                        ))}
                    </ol>
                </Part>
            )}
            {c.flaws.length > 0 && (
                <Part title="Known flaws, most urgent first">
                    <table>
                        <thead><tr><th>Flaw</th><th>Priority</th><th>Package</th><th>Fixed in</th></tr></thead>
                        <tbody>{c.flaws.map((f) => <tr key={f.id}><td>{f.id}</td><td>{f.malware ? "Malware" : f.tier}</td><td>{f.packages.map(packageLabel).join(", ")}</td><td>{[...new Set(f.packages.flatMap((p) => p.fixed))].join(", ") || "No fix published"}</td></tr>)}</tbody>
                    </table>
                </Part>
            )}
            {c.seen.length > 0 && (
                <Part title="Addresses and files">
                    <p className="report-small">Written with [.] so that they cannot be opened by accident.</p>
                    <table>
                        <thead><tr><th>What</th><th>Value</th><th>What is known</th></tr></thead>
                        <tbody>{c.seen.map((s) => <tr key={s.type + s.value}><td>{NAME[s.type]}</td><td className="report-value">{safeValue(s)}</td><td>{s.bad ? `Listed as harmful by ${s.bad.source}` : [s.note, s.known].filter(Boolean).join(". ") || "Seen. Its reputation was not checked"}</td></tr>)}</tbody>
                    </table>
                </Part>
            )}
            {c.techniques.length > 0 && <Part title="MITRE ATT&CK techniques"><p>Suggested by the AI model, not confirmed: {c.techniques.map((t) => `${t.id} ${t.name}`).join(", ")}.</p></Part>}
            {c.checks.length > 0 && (
                <Part title="What was checked">
                    <table><tbody>{c.checks.map((x) => <tr key={x.name}><td>{x.name}</td><td>{x.ran ? "Ran" : "Did not run"}</td><td>{x.words}</td></tr>)}</tbody></table>
                </Part>
            )}
            {text && (
                <Part title="The text that was checked">
                    <pre>{text.slice(0, LONG)}</pre>
                    {text.length > LONG && <p className="report-small">Shortened: the first {LONG.toLocaleString("en-US")} of {text.length.toLocaleString("en-US")} characters.</p>}
                </Part>
            )}
            <Part title="Limits of this report">
                <ul className="report-notes">
                    {c.notes.map((n) => <li key={n}>{safe(n)}</li>)}
                    <li>This is an automatic check. No person reviewed it. Finding nothing is not proof that something is safe.</li>
                </ul>
            </Part>
        </article>,
        document.body,
    );
}
