// Live Threats: attacks on decoy servers as they happen, on a globe, and below them the malware
// links just reported to URLhaus, as a map, a timeline and a table of the same reports.

import { Fragment, useMemo, useState } from "react";
import PageLink from "../../components/Shell/PageLink";
import { usePhone } from "../../hooks/usePhone";
import { useAttackDay } from "../../hooks/useAttacks";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { feedHeadline, feedRows, meaningOf, severityWord } from "../../utils/feedReport";
import { handOff } from "../../utils/handoff";
import { countryName, feedView, shortDay } from "../../utils/watch";
import Arrivals from "./Arrivals";
import Day from "./Day";
import FlatMap from "./FlatMap";
import Hall from "./hall/Hall";
import "../../components/Lookup/lookup.css";
import "./intel.css";

const LEVELS = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

function Details({ row, onNavigate }) {
    const [first] = row.list;
    const facts = [
        ["Reported", `${row.at ? `${shortDay(row.at)}, ` : ""}${row.time} UTC`],
        ["Server is in", countryName(row.country)],
        ["Address", first.ip && first.ip !== row.host ? first.ip : null],
        ["State when reported", row.state],
        ["Severity", severityWord(row.severity)],
        ["Confidence", Number.isFinite(first.confidence) ? `${first.confidence}%` : null],
        ["Likely technique", first.mitre ? `MITRE ${first.mitre}` : null],
        ["Sector", first.sector && first.sector !== "Unclassified" ? first.sector : null],
    ].filter(([, v]) => v);
    return (
        <>
            <h2>{row.type}</h2>
            <p>{row.host}</p>
            <dl className="ns-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {meaningOf(row.type) && <p>{meaningOf(row.type)}</p>}
            <div className="intel-go">
                <PageLink to="/osint" className="ns-link" onNavigate={(to) => { handOff("/osint", row.host); onNavigate(to); }}>Look up this server</PageLink>
                {row.list.filter((i) => /^https:\/\/urlhaus\.abuse\.ch\//.test(i.reference ?? "")).slice(0, 5).map((i, n, all) => (
                    <a key={i.id} className="ns-link" href={i.reference} target="_blank" rel="noopener noreferrer">URLhaus record{all.length > 1 ? ` ${n + 1}` : ""}</a>
                ))}
            </div>
            {row.list.length > 5 && <p>{row.list.length - 5} more records of this server are on URLhaus.</p>}
        </>
    );
}

export default function Intelligence({ onNavigate }) {
    const { feed, error, isPaused, pause, resume } = useThreatFeed({ maxItems: 100, intervalMs: 20_000 });
    const [type, setType] = useState(null);
    const [level, setLevel] = useState("");
    const [place, setPlace] = useState(null);
    const [open, setOpen] = useState(null);
    const phone = usePhone();
    const { day, error: dayError } = useAttackDay();

    const view = useMemo(() => feedView(feed), [feed]);
    const rows = useMemo(() => feedRows(feed), [feed]);
    const shown = rows.filter((r) => (!type || r.type === type) && (!level || r.list.some((i) => i.severity === level)) && (!place || countryName(r.country) === place));
    const some = feed.length > 0;
    const off = /not configured/i.test(error ?? "");
    const head = some ? feedHeadline(feed)
        : off ? { title: "The live feed is not set up", words: "This server has no URLhaus key, so it has no reports to show. The key is free from auth.abuse.ch and goes in the server’s settings." }
            : error ? { title: "The feed did not answer", words: `${error.replace(/\.$/, "")}. Sentinel tries again by itself every 20 seconds.` }
                : { title: "Asking for the latest reports", words: "URLhaus is a public list of links that serve malware." };
    const card = place ? rows.find((r) => countryName(r.country) === place) : null;
    const levels = LEVELS.map((s) => [s, feed.filter((i) => i.severity === s).length]).filter(([, n]) => n > 0);
    const filtered = Boolean(type || level || place);

    return (
        <>
            <Hall day={day} />
            <div className="ns-work day-work"><Day day={day} error={dayError} onNavigate={onNavigate} /></div>

            <section className="intel" aria-label="Malware links just reported">
                <FlatMap places={view.places} chosen={place} onChoose={setPlace}>{card}</FlatMap>
                <div className="intel-now" role="status">
                    <h2>{head.title}</h2>
                    <p>{head.words}</p>
                    {some && error && <p className="intel-stale">The last refresh failed, so these may be out of date. {error}</p>}
                </div>
                {card && <aside className="ns-lit intel-card" aria-label={`Newest report in ${place}`}><Details row={card} onNavigate={onNavigate} /></aside>}
            </section>

            <div className="ns-work intel-work">
                {some && (
                    <section>
                        <div className="ns-title-row">
                            <h2>When each report arrived</h2>
                            <span className="ns-quiet">UTC{rows[0]?.at ? `, ${shortDay(rows[0].at)}` : ""}. Times are when URLhaus listed the link.</span>
                        </div>
                        <Arrivals items={feed} />
                    </section>
                )}
                {some && (
                    <section>
                        <div className="ns-title-row">
                            <h2>Reports</h2>
                            <button type="button" className="quiet-button" onClick={isPaused ? resume : pause}>{isPaused ? "Resume updates" : "Pause updates"}</button>
                        </div>
                        <div className="ns-filters intel-filters">
                            <div className="ns-chips" role="group" aria-label="Malware">
                                <button type="button" aria-pressed={!type} onClick={() => setType(null)}>All {feed.length}</button>
                                {view.types.map((t) => <button key={t.type} type="button" aria-pressed={type === t.type} onClick={() => setType(type === t.type ? null : t.type)}>{t.type} {t.count}</button>)}
                            </div>
                            <label className="ns-select">Severity
                                <select value={level} onChange={(e) => setLevel(e.target.value)}>
                                    <option value="">Any</option>
                                    {levels.map(([s, n]) => <option key={s} value={s}>{severityWord(s)} ({n})</option>)}
                                </select>
                            </label>
                            <label className="ns-select">Country
                                <select value={place ?? ""} onChange={(e) => setPlace(e.target.value || null)}>
                                    <option value="">Any</option>
                                    {view.places.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.count})</option>)}
                                </select>
                            </label>
                        </div>
                        {shown.length === 0 ? (
                            <p className="ns-quiet" role="status">No report matches these filters. <button type="button" className="ns-link" onClick={() => { setType(null); setLevel(""); setPlace(null); }}>Show all</button></p>
                        ) : (
                            <table className="ns-table intel-table">
                                <thead><tr><th scope="col">Time</th><th scope="col">Malware</th><th scope="col">Server</th><th scope="col" className="ns-wide-only">Links</th><th scope="col" className="ns-wide-only">Country</th><th scope="col" className="ns-wide-only">State</th><th scope="col" className="ns-wide-only">Severity</th></tr></thead>
                                <tbody>
                                    {shown.map((r) => (
                                        <Fragment key={r.key}>
                                            <tr data-open={open === r.key}>
                                                <td className="ns-quiet">{r.time}{r.fresh && <b className="intel-new">New</b>}</td>
                                                <td>{r.type}</td>
                                                <td>
                                                    <button type="button" className="ns-link" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)}>{r.host}</button>
                                                    <span className="intel-sub">{[countryName(r.country), r.list.length > 1 && `${r.list.length} links`, r.state !== "Online" && r.state].filter(Boolean).join(", ")}</span>
                                                </td>
                                                <td className="ns-wide-only">{r.list.length}</td>
                                                <td className="ns-wide-only">{countryName(r.country)}</td>
                                                <td className="ns-wide-only ns-quiet">{r.state}</td>
                                                <td className="ns-wide-only">{r.severity === "CRITICAL" && <span className="ns-diamond" aria-hidden="true" />}{severityWord(r.severity)}</td>
                                            </tr>
                                            {open === r.key && <tr><td colSpan={phone ? 3 : 7}><div className="ns-lit intel-more"><Details row={r} onNavigate={onNavigate} /></div></td></tr>}
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        <p className="ns-faint" role="status">{filtered ? `Showing ${shown.reduce((n, r) => n + r.list.length, 0)} of ${feed.length} links. ` : ""}{isPaused ? "Updates are paused." : "New reports appear by themselves. The server asks URLhaus at most every five minutes."}</p>
                    </section>
                )}
                {some && (
                    <div className="ns-two">
                        <section>
                            <h2>What the reports carry</h2>
                            <ul className="intel-kinds">
                                {view.types.map((t) => <li key={t.type}><b>{t.type}</b><span>{t.count}</span><i style={{ width: `${(t.count / view.types[0].count) * 100}%` }} aria-hidden="true" />{meaningOf(t.type) && <p>{meaningOf(t.type)}</p>}</li>)}
                            </ul>
                        </section>
                        <section>
                            <h2>Where the servers are</h2>
                            <ul className="intel-kinds">
                                {view.places.map((p) => <li key={p.name}><b>{p.name}</b><span>{p.count}</span><i style={{ width: `${(p.count / view.places[0].count) * 100}%` }} aria-hidden="true" /></li>)}
                            </ul>
                            {view.places.length === 0 && <p className="ns-quiet">No server could be placed on the map.</p>}
                        </section>
                    </div>
                )}
                <section className="intel-read">
                    <h2>How to read this</h2>
                    <ul className="look-notes">
                        <li>The rays come from OffSeq’s Mirage network: decoy servers that nobody has a reason to contact. So every visit counts as hostile, but no real victim is shown. <a className="ns-link" href="https://mirage.offseq.com" target="_blank" rel="noopener noreferrer">OffSeq Cybersecurity</a> publishes the data under <a className="ns-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>; Sentinel joins the steps of one visit into one ray.</li>
                        <li>A ray starts and ends at the middle of a country, because the exact places are not published. Attackers often use hacked or rented computers, so the country of an address does not say who is behind it.</li>
                        <li>It is one network’s view. Countries without decoys look quiet here, though they are attacked too.</li>
                        <li>On the map of malware links, a place is where the server stands, found from its address. It does not say who runs it, or who is attacked.</li>
                        <li>Many of these are hacked home routers and websites, so their owners may be victims too.</li>
                        <li>Severity comes from two facts: whether the link was online when reported, and whether it is on a block list. Critical means both.</li>
                        <li>The malware links are a small, recent sample from one source, not a count of all attacks. Do not open the addresses.</li>
                    </ul>
                    {!some && <p><PageLink to="/cve" onNavigate={onNavigate} className="ns-link">See the flaws attackers use now</PageLink></p>}
                </section>
            </div>
        </>
    );
}
