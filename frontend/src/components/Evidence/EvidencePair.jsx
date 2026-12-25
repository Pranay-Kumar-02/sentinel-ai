// The checked text on the lit surface, beside the findings about it. Each
// finding is joined by a line to the exact words that caused it.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAnalystMode } from "../../hooks/useLocalStorage";
import { traceEvidence } from "../../utils/evidence";
import { formatRetrieved } from "../../utils/time";
import "./evidence.css";

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const tone = (severity) => (["critical", "high"].includes(severity) ? "high" : severity === "medium" ? "medium" : "low");
const httpsOnly = (url) => (typeof url === "string" && url.startsWith("https://") ? url : null);

const SHOWN = 5;

/** Every place a finding was seen: the first five, the rest on request. */
function Places({ list = [], count = list.length, open }) {
    if (list.length === 0) return null;
    const line = (p) => <li key={p.key ?? p.at}>{p.at && <span>{p.at}</span>}{p.code && <code>{p.code}</code>}{p.note && <span>{p.note}</span>}</li>;
    return (
        <>
            <ul className="ns-places">{list.slice(0, SHOWN).map(line)}</ul>
            {list.length > SHOWN && (
                <details open={open}>
                    <summary>Show {count - SHOWN} more</summary>
                    <ul className="ns-places">{list.slice(SHOWN).map(line)}{count > list.length && <li>and {count - list.length} more</li>}</ul>
                </details>
            )}
        </>
    );
}

function Finding({ f, Title = "h2" }) {
    const [analyst] = useAnalystMode();
    const link = httpsOnly(f.source_url);
    return (
        <li data-tone={tone(f.severity)} data-n={f.n}>
            <span className="ns-n">{f.n}</span>
            <div>
                <Title>{f.title}</Title>
                <p>{f.explanation}</p>
                {f.recommendation && <p className="ns-do">{f.recommendation}</p>}
                {f.link && <p><a className="ns-link" href={f.link.url} target="_blank" rel="noopener noreferrer">{f.link.label}</a></p>}
                <p className="ns-meta"><b>{cap(f.severity)}</b>{f.confidence ? `, ${f.confidence} confidence` : ""}{f.places?.length > 1 ? `, ${f.count ?? f.places.length} places` : ""}</p>
                <Places list={f.places} count={f.count} open={analyst} />
                {f.source && <details open={analyst}>
                    <summary>Why, and what could be wrong</summary>
                    {f.entity && <p>Found: {f.entity}</p>}
                    {f.confidence_reason && <p>{f.confidence_reason}</p>}
                    {f.false_positive_notes && <p>Could be harmless: {f.false_positive_notes}</p>}
                    {f.limitations && <p>Limits: {f.limitations}</p>}
                    <p>
                        {link ? <a className="ns-link" href={link} target="_blank" rel="noopener noreferrer">{f.source}</a> : f.source}
                        , checked {formatRetrieved(f.retrieved_at)}. {cap(f.category?.replaceAll("_", " "))}, ID {f.id}
                    </p>
                </details>}
            </div>
        </li>
    );
}

/** The findings alone, most severe first, for pages without a checked text. */
export function FindingList({ findings }) {
    const { findings: list } = traceEvidence("", findings);
    return <ol className="ns-find">{list.map((f) => <Finding key={f.id ?? f.n} f={f} Title="h3" />)}</ol>;
}

/** Lines from the end of each marked phrase to its finding, measured on screen. */
function useLines(box, sheet, key) {
    const [lines, setLines] = useState([]);
    useLayoutEffect(() => {
        const root = box.current;
        if (!root || !sheet.current) return undefined;
        const measure = () => {
            if (window.innerWidth <= 1000) return setLines([]);
            const o = root.getBoundingClientRect();
            const edge = sheet.current.getBoundingClientRect().right - o.left;
            const view = sheet.current.querySelector(".ns-msg")?.getBoundingClientRect();
            const used = [];
            const seen = new Set();
            const next = [];
            for (const mark of root.querySelectorAll("mark[data-ends]")) {
                for (const n of mark.dataset.ends.split(" ").filter(Boolean)) {
                    if (seen.has(n)) continue; // one line for each finding, from its first words
                    const a = [...mark.getClientRects()].at(-1);
                    if (a.bottom < view.top || a.bottom > view.bottom) continue; // scrolled out of the sheet
                    seen.add(n);
                    const li = root.querySelector(`li[data-n="${n}"]`);
                    if (!li) continue;
                    const b = li.querySelector(".ns-n").getBoundingClientRect();
                    let y = a.bottom - o.top - 1.5;
                    while (used.some((u) => Math.abs(u - y) < 5)) y += 5;
                    used.push(y);
                    const end = b.left - o.left - 4;
                    const y2 = b.top + b.height / 2 - o.top;
                    const i = next.length;
                    const turn = edge + (end - edge) * (y2 < y ? 0.28 + 0.13 * (i % 4) : 0.8 - 0.13 * (i % 4));
                    next.push({ n, tone: li.dataset.tone, i, on: `M${a.right - o.left + 4} ${y}H${edge}`, off: `M${edge} ${y}H${turn}V${y2}H${end}` });
                }
            }
            return setLines(next);
        };
        measure();
        const watch = new ResizeObserver(measure); // also fires when a finding is opened
        watch.observe(root);
        document.fonts?.ready.then(measure);
        const scroller = sheet.current;
        scroller.addEventListener("scroll", measure, true);
        return () => {
            watch.disconnect();
            scroller.removeEventListener("scroll", measure, true);
        };
    }, [box, sheet, key]);
    return lines;
}

/** `body` replaces the text when a page marks its own words. Its marks carry data-ends with the finding's number. */
export default function EvidencePair({ text, body = null, code = false, label, note, findings, empty, pre = null, after = null }) {
    const traced = useMemo(() => (body ? { findings: (findings ?? []).map((f, i) => ({ ...f, n: i + 1 })) } : traceEvidence(text ?? "", findings ?? [])), [body, text, findings]);
    const box = useRef(null);
    const sheet = useRef(null);
    const lines = useLines(box, sheet, traced);
    return (
        <div className="ns-pair" ref={box}>
            <div>
                <div className="ns-lit" ref={sheet}>
                    <div className="ns-cap"><span>{label}</span><span>{note}</span></div>
                    {pre}
                    {body}
                    {!body && text && (
                        <p className="ns-msg" data-code={code} data-long={text.length > 700} tabIndex={text.length > 700 ? 0 : undefined}>
                            {traced.parts.map((p, i) => (p.marks.length === 0 ? p.text : (
                                <mark key={i} data-tone={tone(p.severity)} data-ends={p.ends.join(" ")}>
                                    {p.text}{p.ends.map((n) => <sup key={n}>{n}</sup>)}
                                </mark>
                            )))}
                        </p>
                    )}
                </div>
                {after}
            </div>
            <div>
                {traced.findings.length > 0
                    ? <ol className="ns-find">{traced.findings.map((f) => <Finding key={f.id ?? f.n} f={f} />)}</ol>
                    : empty}
            </div>
            <svg className="ns-trace" aria-hidden="true">
                {lines.map((l) => (
                    <g key={l.n} style={{ "--i": l.i }}>
                        <path pathLength="1" className="ns-trace-on" data-tone={l.tone} d={l.on} />
                        <path pathLength="1" className="ns-trace-off" data-tone={l.tone} d={l.off} />
                    </g>
                ))}
            </svg>
        </div>
    );
}
