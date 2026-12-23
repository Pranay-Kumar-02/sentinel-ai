// CVE Pulse: vulnerabilities in the order attackers make urgent, not in score
// order. NVD records, ranked with CISA KEV, FIRST EPSS and CISA SSVC.

import { useState } from "react";
import FlawList from "../../components/CVE/FlawList";
import PrioritizePanel from "../../components/CVE/PrioritizePanel";
import UrgencyPlot from "../../components/CVE/UrgencyPlot";
import VerdictHead from "../../components/Evidence/VerdictHead";
import LookupForm from "../../components/Lookup/LookupForm";
import Waiting from "../../components/Lookup/Waiting";
import { useLookup } from "../../hooks/useLookup";
import { useRecentCves } from "../../hooks/useRecentCves";
import { feedsLine } from "../../utils/cvePriority";
import { useHandoff } from "../../utils/handoff";
import { markCheckUsed } from "../../utils/scoreEngine";
import { showFlaw } from "../../utils/showFlaw";
import { exploited } from "../../utils/watch";

const POPULAR = ["Chrome", "Windows", "Apache", "WordPress", "OpenSSL", "Android", "iOS", "Linux kernel", "nginx", "PHP"];
const DAYS = [[0, "All years"], [7, "7 days"], [30, "30 days"], [90, "90 days"]];
const LEVELS = [["", "Any score"], ["CRITICAL", "Critical"], ["HIGH", "High"], ["MEDIUM", "Medium"], ["LOW", "Low"]];

const sources = (feeds) => feedsLine(feeds)?.replace(" · ", " and ");

/** The one flaw asked for by number, or the only result. NVD also returns near matches. */
const exactOf = (d) => d.cves.find((c) => c.id === d.keyword.toUpperCase()) ?? (d.cves.length === 1 ? d.cves[0] : null);

function searchHead(d) {
    if (d.cves.length === 0) return { title: "Nothing matches", words: `NVD has no flaw for “${d.keyword}” with these filters. Try all years and any score, or a shorter name.` };
    const act = d.tiers?.act ?? 0;
    const one = exactOf(d);
    if (one) return { title: one.priority?.kev?.name ?? one.id, words: exploited([one]).length ? "Attackers are using this one. Patch it first." : "No source here reports attacks with this one." };
    return {
        title: act ? `${act} ${act === 1 ? "needs" : "need"} action now` : "None is known to be exploited",
        words: `${d.total.toLocaleString("en-US")} ${d.total === 1 ? "flaw matches" : "flaws match"} “${d.keyword}” in NVD. The ${d.showing} most urgent are listed.`,
    };
}

function Filters({ days, level, onChange }) {
    return (
        <div className="ns-filters">
            <div className="ns-chips" role="group" aria-label="Published in the last">{DAYS.map(([v, name]) => <button key={v} type="button" aria-pressed={days === v} onClick={() => onChange(v, level)}>{name}</button>)}</div>
            <div className="ns-chips" role="group" aria-label="CVSS level">{LEVELS.map(([v, name]) => <button key={name} type="button" aria-pressed={level === v} onClick={() => onChange(days, v)}>{name}</button>)}</div>
        </div>
    );
}

export default function CVEPulse() {
    const [word, setWord] = useState("");
    const [days, setDays] = useState(0);
    const [level, setLevel] = useState("");
    const { data, error, loading, startedAt, run, reset } = useLookup();
    const recent = useRecentCves();

    const search = (q, d = days, l = level) => {
        setWord(q);
        const params = new URLSearchParams({ keyword: q, days: d, limit: 20 });
        if (l) params.set("severity", l);
        run(`/cve/search?${params}`).then((ok) => ok && markCheckUsed("cve"));
    };
    useHandoff("/cve", (value) => search(value, 0, ""));
    const change = (d, l) => {
        setDays(d);
        setLevel(l);
        if (data && word.trim()) search(data.keyword, d, l); // the results on screen follow the filters
    };
    const exact = data ? exactOf(data) : null;
    const list = data?.cves.filter((c) => c !== exact) ?? (loading ? [] : recent.cves);
    const head = loading ? { title: "Searching the database", words: "Reading NVD, then checking each flaw against the attack records." }
        : data ? searchHead(data)
            : { title: "Fix what attackers use first", words: "A high score says how bad a flaw could be. It does not say anyone is using it. This page puts flaws with evidence of attacks on top." };

    return (
        <>
            <VerdictHead scale={false} title={head.title}><p>{head.words}</p></VerdictHead>
            <div className="ns-work">
                <section className="cve-search">
                    {loading ? <Waiting since={startedAt} onCancel={reset}>NVD can be slow for common words.</Waiting> : (
                        <>
                            <LookupForm label="Software name or CVE number" value={word} onChange={setWord} onSubmit={(q) => search(q)} placeholder="openssl" button="Search" error={error} />
                            <div className="cve-under">
                                <Filters days={days} level={level} onChange={change} />
                                {data
                                    ? <button type="button" className="ns-link" onClick={() => { reset(); setWord(""); }}>Back to this week’s flaws</button>
                                    : <div className="look-tries"><span className="ns-quiet">Often searched</span>{POPULAR.map((p) => <button key={p} type="button" className="ns-link" onClick={() => search(p)}>{p}</button>)}</div>}
                            </div>
                        </>
                    )}
                </section>

                {exact && (
                    <section>
                        <h2>The record</h2>
                        <p className="ns-quiet cve-lead">{sources(data.feeds)}.</p>
                        <FlawList key={exact.id} cves={[exact]} openOnly />
                    </section>
                )}

                {!loading && (!data || list.length > 0) && (
                    <section>
                        <h2>{exact ? "Also matched" : data ? "Most urgent first" : "This week’s critical and high flaws"}</h2>
                        {!data && recent.status === "loading" && <p className="ns-quiet" role="status">Asking the National Vulnerability Database. This can take a few seconds.</p>}
                        {!data && recent.status === "failed" && <p className="ns-quiet" role="alert">The database or the Sentinel server did not answer. Search may still work.</p>}
                        {!data && recent.status === "ready" && list.length === 0 && <p className="ns-quiet">The database returned no critical or high flaws for the last 7 days. It may be busy, so check again later.</p>}
                        {list.length > 0 && (
                            <>
                                {!exact && <p className="ns-quiet cve-lead">{sources(data ? data.feeds : recent.feeds)}. {data?.note ?? (!data && "The ten most urgent of each level.")}</p>}
                                {list.length > 2 && !exact && <UrgencyPlot cves={list} onPick={showFlaw} />}
                                <FlawList key={data ? `${data.keyword}${days}${level}` : "week"} cves={list} />
                                <p className="ns-faint cve-gap">Levels are filtered by the CVSS 3 score. Where a newer CVSS 4 score exists it is the one shown, so a “high” flaw can show a lower number. The order is a simple rule based on public records, not a prediction for your own network.</p>
                            </>
                        )}
                    </section>
                )}

                {!data && !loading && <PrioritizePanel />}
            </div>
        </>
    );
}
