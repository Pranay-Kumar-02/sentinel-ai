// Certificate Watch: certificates issued for names that contain your brand,
// and which of those sites show no sign of being yours.

import { useMemo, useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import ExportPanel from "../../components/Export/ExportPanel";
import LookupForm from "../../components/Lookup/LookupForm";
import Waiting from "../../components/Lookup/Waiting";
import PageLink from "../../components/Shell/PageLink";
import { useLookup } from "../../hooks/useLookup";
import { certificateCase } from "../../utils/caseReport";
import { STATUS_META, certificateSpans, defang, loadWatchlist, newSites, recordCheck, saveWatchlist } from "../../utils/ctWatch";
import { dayText } from "../../utils/domainReport";
import { handOff } from "../../utils/handoff";
import "./recon.css";

const FIRST = 20;
const count = (n, one) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;
const safeHttpsUrl = (url) => (typeof url === "string" && url.startsWith("https://") ? url : null);
const when = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "an unknown date" : d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
};
const day = (iso) => (iso && !Number.isNaN(Date.parse(iso)) ? dayText(Date.parse(iso)) : "unknown");

function Site({ item, span, fresh, onOpen }) {
    const link = safeHttpsUrl(item.crtsh_url);
    const why = [...item.signals, ...item.evidence];
    return (
        <li data-status={item.status}>
            <div className="ct-who">
                <h3>{defang(item.site)}{fresh && <b className="ct-new">New since last check</b>}</h3>
                {item.status === "inactive" && <p>{STATUS_META.inactive.label}. {STATUS_META.inactive.help}.</p>}
                {why.length > 0 && <ul>{why.map((s) => <li key={s}>{s}</li>)}</ul>}
                {item.certificates > 0 && <details>
                    <summary>{count(item.name_count, "name")} on the certificates</summary>
                    <p>{item.names.map(defang).join(", ")}{item.name_count > item.names.length ? `, and ${(item.name_count - item.names.length).toLocaleString("en-US")} more` : ""}</p>
                </details>}
                <p className="ct-go">
                    <button type="button" className="ns-link" onClick={() => onOpen(item.site)}>Look up this domain</button>
                    {link && <a className="ns-link" href={link} target="_blank" rel="noopener noreferrer">Certificates on crt.sh</a>}
                </p>
            </div>
            <div className="ct-when">
                {span && <div className="ct-span" aria-hidden="true"><i style={{ left: `${span.left}%`, width: `${span.width}%` }} /></div>}
                {item.first_seen && <p>{day(item.first_seen)}{item.last_seen !== item.first_seen ? ` to ${day(item.last_seen)}` : ""}</p>}
                {item.certificates > 0 && <p>{count(item.certificates, "certificate")}, {item.issuers.join(", ")}</p>}
                {item.registrar && <p>Registrar: {item.registrar}</p>}
            </div>
        </li>
    );
}

const stoppedEmpty = (data) => data.counts.investigate === 0 && data.completeness === "incomplete";
const headTitle = (data) => (stoppedEmpty(data) ? "The search did not finish" : data.counts.investigate ? `${count(data.counts.investigate, "site")} using “${data.brand}” may not be yours` : data.completeness === "unknown" ? `Nothing came back for “${data.brand}”` : `No unexplained sites using “${data.brand}”`);

function Result({ data, fresh, previous, onOpen }) {
    const [all, setAll] = useState(false);
    const review = data.items.filter((i) => i.status === "investigate" || i.status === "inactive");
    const owned = data.items.filter((i) => i.status === "owned" || i.status === "official");
    const { spans, from, to } = certificateSpans(review);
    const shown = all ? review : review.slice(0, FIRST);
    const report = useMemo(() => certificateCase(data, headTitle(data)), [data]);
    return (
        <div className="ns-work">
            {data.completeness !== "complete" && (
                <section className="look-partial" role={data.completeness === "incomplete" ? "alert" : undefined}>
                    <h2>{data.completeness === "incomplete" ? "The search did not finish" : data.completeness === "names_only" ? "Checked another way this time" : "About how complete this is"}</h2>
                    <p>{data.completeness_note}</p>
                    {data.completeness === "incomplete" && data.items.length > 0 && <p>What did come back is below. It was not saved to your watchlist, because sites may be missing.</p>}
                </section>
            )}
            {previous && <p>{fresh.size > 0 ? `${count(fresh.size, "new site")} to look into` : "No new sites to look into"} since your last check on {when(previous.lastChecked)}.</p>}
            {review.length > 0 && (
                <section className="ns-lit ct-sheet">
                    <div className="ns-cap"><h2>No sign that these are yours, riskiest first</h2>{from && <span className="ct-axis">{day(from)} to {day(to)}</span>}</div>
                    <ol>{shown.map((i) => <Site key={i.site} item={i} span={spans.get(i.site)} fresh={fresh.has(i.site)} onOpen={onOpen} />)}</ol>
                    {review.length > shown.length && <p className="ct-more"><button type="button" className="ns-btn" onClick={() => setAll(true)}>Show all {review.length}</button></p>}
                </section>
            )}
            {review.length === 0 && data.items.length > 0 && data.completeness !== "incomplete" && <section><h2>Nothing to look into in this data</h2><p className="ns-quiet look-hint">Every site found shows signs of being yours.</p></section>}
            {owned.length > 0 && (
                <section>
                    <h2>Likely yours</h2>
                    <details className="ct-owned">
                        <summary>Show {count(owned.length, "site")}</summary>
                        <ul className="look-notes">{owned.map((i) => <li key={i.site}><b>{defang(i.site)}</b> {STATUS_META[i.status].label}{i.evidence.length ? `: ${i.evidence.join("; ")}` : ""}</li>)}</ul>
                    </details>
                </section>
            )}
            <section>
                <h2>About this search</h2>
                <dl className="look-facts">
                    {[["Certificates still valid", data.certificates_found.toLocaleString("en-US")], ["Newest certificate in the data", data.newest_certificate ? day(data.newest_certificate) : "None"], ["Sites", `${data.sites}: ${data.counts.investigate} to look into, ${data.counts.owned + data.counts.official} likely yours, ${data.counts.inactive} inactive`], ["Source", data.source]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                <ul className="look-notes">{data.completeness === "complete" && data.completeness_note && <li>{data.completeness_note}</li>}{data.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
            </section>
            {review.length > 0 && <ExportPanel report={report} raw={data} kind="certificates" />}
        </div>
    );
}

export default function CTWatch({ onNavigate }) {
    const { data, error, loading, startedAt, run, reset } = useLookup();
    const [target, setTarget] = useState("");
    const [fresh, setFresh] = useState(new Set());
    const [previous, setPrevious] = useState(null);
    const [watchlist, setWatchlist] = useState(() => loadWatchlist());

    async function check(value) {
        setTarget(value);
        window.scrollTo({ top: 0, behavior: "instant" });
        const answer = await run(`/ct/watch?target=${encodeURIComponent(value)}`);
        if (!answer) return;
        const prior = watchlist.find((w) => w.target === (answer.official_domain ?? answer.brand));
        setPrevious(prior ?? null);
        setFresh(newSites(answer.items, prior?.seen));
        // A check by likely names covers other sites than a certificate search, so it would make "new since last time" wrong.
        if (!["incomplete", "names_only"].includes(answer.completeness) && answer.items.length > 0) {
            const next = recordCheck(watchlist, answer);
            setWatchlist(next);
            saveWatchlist(next);
        }
    }
    function remove(t) {
        const next = watchlist.filter((w) => w.target !== t);
        setWatchlist(next);
        saveWatchlist(next);
    }
    const open = (site) => { handOff("/osint", site); onNavigate?.("/osint"); };

    if (data) {
        const empty = stoppedEmpty(data);
        return (
            <>
                <VerdictHead scale={false} title={headTitle(data)}>
                    <p>{empty ? "This is not an all-clear. Try again later." : `${data.completeness === "names_only" ? `Found by looking up ${data.names_tried} likely names.` : `Found in ${count(data.certificates_found, "valid certificate")}.`} No sign of ownership is a reason to look, not proof of harm.`}</p>
                    <div className="look-again">
                        <button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setTarget(""); }}>Check another name</button>
                        {["incomplete", "names_only"].includes(data.completeness) && <button type="button" className="ns-btn" data-quiet="" onClick={() => check(target)}>Try again</button>}
                    </div>
                </VerdictHead>
                <Result data={data} fresh={fresh} previous={previous} onOpen={open} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title={`Searching certificates for ${target}`} />
                <div className="ns-work"><Waiting since={startedAt} onCancel={reset}>The public search, crt.sh, is slow and often overloaded. This can take a minute.</Waiting></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead scale={false} title="See who gets certificates in your name">
                <p>Every trusted HTTPS certificate is published. A fake site using your name leaves a trace here, often before it is used.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <LookupForm label="Your domain, or a brand name" value={target} onChange={setTarget} onSubmit={check} placeholder="example.com" button="Search certificates" error={error} hint="A domain works better than a brand name: it lets Sentinel recognise which sites are yours. Sentinel never connects to the sites it finds." />
                    <section>
                        <h2>Your watchlist</h2>
                        {watchlist.length === 0 ? <p className="ns-quiet look-hint">Names you check are kept here, in this browser. Check again later to see only what is new.</p> : (
                            <ul className="ct-watch">
                                {watchlist.map((w) => (
                                    <li key={w.target}>
                                        <button type="button" className="ns-link" onClick={() => check(w.target)} aria-label={`Check ${w.target} again`}>{w.target}</button>
                                        <span>{w.investigate} to look into, checked {when(w.lastChecked)}</span>
                                        <button type="button" className="icon-button" onClick={() => remove(w.target)} aria-label={`Remove ${w.target} from the watchlist`}>×</button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p className="ns-quiet look-hint">This finds your exact name. For misspellings, use <PageLink to="/typosquat" onNavigate={onNavigate} className="ns-link">Look-alike Domains</PageLink>.</p>
                    </section>
                </div>
            </div>
        </>
    );
}
