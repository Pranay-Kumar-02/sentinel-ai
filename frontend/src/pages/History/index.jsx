// Scan History: every check kept in this browser, by day.

import { useMemo, useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import VerdictMark from "../../components/Evidence/VerdictMark";
import { VERDICT } from "../../components/Evidence/verdicts";
import PageLink from "../../components/Shell/PageLink";
import { useScanHistory } from "../../hooks/useLocalStorage";
import { usePhone } from "../../hooks/usePhone";
import { handOff } from "../../utils/handoff";
import { KIND, byDay, dayGroups, dayTitle, toCsv } from "../../utils/records";
import { normalizeVerdict } from "../../utils/riskCalculator";
import "./history.css";

const LEVELS = ["SAFE", "SUSPICIOUS", "DANGEROUS", "CRITICAL", "UNKNOWN"];
const CUT = 120; // longer inputs are kept only up to here
const STACK = 5;
const verdictOf = (h) => normalizeVerdict(h.verdict);
const checks = (n) => `${n} ${n === 1 ? "check" : "checks"}`;
const short = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** A mark for every check on its day. A day is also a filter. */
function DayStrip({ history, day, onDay }) {
    const phone = usePhone();
    const count = phone ? 14 : 28;
    const days = useMemo(() => byDay(history, count), [history, count]);
    return (
        <section>
            <h2>The last {count === 28 ? "four" : "two"} weeks</h2>
            <div className="hist-days">
                <div className="hist-strip" role="group" aria-label="Show one day">
                    {days.map((d) => (
                        <button key={d.day} type="button" disabled={d.items.length === 0} aria-pressed={day === d.day} aria-label={`${dayTitle(d.day)}: ${checks(d.items.length)}`} onClick={() => onDay(day === d.day ? null : d.day)}>
                            {d.items.slice(0, STACK).map((h) => <VerdictMark key={h.id} verdict={verdictOf(h)} size={17} />)}
                            {d.items.length > STACK && <span>+{d.items.length - STACK}</span>}
                        </button>
                    ))}
                </div>
                <div className="hist-axis" aria-hidden="true">{days.map((d, i) => <span key={d.day}>{i === count - 1 ? "Today" : i % 7 === 0 ? short(d.day) : ""}</span>)}</div>
            </div>
        </section>
    );
}

function Entry({ item, onNavigate, onRemove }) {
    const [open, setOpen] = useState(false);
    const v = verdictOf(item);
    const when = new Date(item.timestamp);
    const known = !Number.isNaN(when.getTime());
    const cut = (item.input ?? "").length >= CUT;
    const again = item.input && !cut && ["message", "url", "domain"].includes(item.scanType);
    return (
        <li>
            <button type="button" className="hist-row" aria-expanded={open} onClick={() => setOpen(!open)}>
                <span><VerdictMark verdict={v} />{VERDICT[v].word}</span>
                <span>{item.input || "No text kept"}</span>
                <span>{KIND[item.scanType] ?? item.scanType}</span>
                <span>{known && when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
            </button>
            {open && (
                <div className="ns-lit hist-open">
                    <p>{item.input || "No text was kept for this check."}{cut && "…"}</p>
                    <dl className="ns-facts">
                        <div><dt>When</dt><dd>{known ? when.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" }) : "Unknown"}</dd></div>
                        {item.riskScore > 0 && <div><dt>Risk score</dt><dd>{item.riskScore} of 100</dd></div>}
                        {item.confidence > 0 && <div><dt>Confidence</dt><dd>{item.confidence}%</dd></div>}
                    </dl>
                    {cut && <p className="look-hint">Only the first {CUT} characters are kept.</p>}
                    <div className="hist-actions">
                        {again && <button type="button" className="ns-btn" onClick={() => { handOff("/scanner", item.input, item.scanType === "domain" ? "url" : item.scanType); onNavigate("/scanner"); }}>Check it again</button>}
                        <button type="button" className="ns-link" onClick={onRemove}>Remove from history</button>
                    </div>
                </div>
            )}
        </li>
    );
}

/** Save a copy, or delete everything after a second, plain question. */
function Keep({ history, onClear }) {
    const [sure, setSure] = useState(false);
    const save = () => {
        const url = URL.createObjectURL(new Blob([`\uFEFF${toCsv(history)}`], { type: "text/csv" }));
        Object.assign(document.createElement("a"), { href: url, download: "sentinel-history.csv" }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
        <section>
            <h2>Keep or delete</h2>
            <p className="ns-quiet look-hint">This list lives only in this browser, up to 50 checks. Clearing your browsing data also clears it.</p>
            {sure ? (
                <div className="hist-keep" role="group" aria-label="Delete history">
                    <b>Delete all {checks(history.length)}? This cannot be undone.</b>
                    <button type="button" className="ns-btn" onClick={() => { onClear(); setSure(false); }}>Delete all</button>
                    <button type="button" className="ns-link" onClick={() => setSure(false)}>Keep them</button>
                </div>
            ) : (
                <div className="hist-keep">
                    <button type="button" className="ns-btn" data-quiet="" onClick={save}>Save as a spreadsheet</button>
                    <button type="button" className="ns-link" onClick={() => setSure(true)}>Delete all</button>
                </div>
            )}
        </section>
    );
}

export default function History({ onNavigate }) {
    const { history, removeAt, clearHistory } = useScanHistory();
    const [search, setSearch] = useState("");
    const [level, setLevel] = useState("");
    const [day, setDay] = useState(null);

    const counts = useMemo(() => Object.fromEntries(LEVELS.map((l) => [l, history.filter((h) => verdictOf(h) === l).length])), [history]);
    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return history.filter((h) => (!level || verdictOf(h) === level) && (!q || (h.input ?? "").toLowerCase().includes(q)) && (day === null || new Date(h.timestamp).setHours(0, 0, 0, 0) === day));
    }, [history, level, search, day]);

    if (history.length === 0) {
        return (
            <>
                <VerdictHead scale={false} title="Nothing checked yet">
                    <p>Every message, link and file you check is listed here, in this browser only. Nobody else can see it.</p>
                    <div className="look-again"><PageLink to="/scanner" onNavigate={onNavigate} className="ns-btn">Check something</PageLink></div>
                </VerdictHead>
            </>
        );
    }
    const bad = counts.DANGEROUS + counts.CRITICAL;
    const narrowed = shown.length !== history.length;
    return (
        <>
            <VerdictHead scale={false} title={bad ? `${bad} of ${history.length} ${history.length === 1 ? "check was" : "checks were"} dangerous` : `${checks(history.length)}, none dangerous`}>
                <p>{counts.SAFE} safe, {counts.SUSPICIOUS} suspicious{counts.UNKNOWN > 0 && `, ${counts.UNKNOWN} without a verdict`}. Kept in this browser only.</p>
            </VerdictHead>
            <div className="ns-work">
                <DayStrip history={history} day={day} onDay={setDay} />
                <section>
                    <h2>{day === null ? "All checks" : dayTitle(day)}</h2>
                    <div className="hist-tools">
                        <label className="hist-search">Find<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Part of the text or address" /></label>
                        <div className="ns-chips" role="group" aria-label="Verdict">
                            <button type="button" aria-pressed={!level} onClick={() => setLevel("")}>All</button>
                            {LEVELS.filter((l) => counts[l] > 0).map((l) => <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(level === l ? "" : l)}>{VERDICT[l].word} {counts[l]}</button>)}
                        </div>
                        <span role="status" className="ns-quiet">{narrowed && `${shown.length} of ${history.length} shown`}</span>
                        {narrowed && <button type="button" className="ns-link" onClick={() => { setSearch(""); setLevel(""); setDay(null); }}>Show all</button>}
                    </div>
                    {shown.length === 0 && <p className="ns-quiet hist-group">No check matches this.</p>}
                    {dayGroups(shown).map((g) => (
                        <div key={g.day} className="hist-group">
                            {day === null && <h3>{g.title}</h3>}
                            <ul className="hist-list">{g.items.map((h) => <Entry key={h.id} item={h} onNavigate={onNavigate} onRemove={() => removeAt(history.indexOf(h))} />)}</ul>
                        </div>
                    ))}
                </section>
                <Keep history={history} onClear={clearHistory} />
            </div>
        </>
    );
}
