// Command Center: what is being attacked, where malware is being served, what
// was checked here, and what to do next. Every number comes from a live answer.

import { useMemo, useState } from "react";
import RecentScans from "../../components/Evidence/RecentScans";
import PageLink from "../../components/Shell/PageLink";
import { NAV_GROUPS } from "../../components/Sidebar/navigation";
import { useRecentCves } from "../../hooks/useRecentCves";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { feedsLine, tierStyle } from "../../utils/cvePriority";
import { handOff } from "../../utils/handoff";
import { exploited, feedView, shortDay, situation } from "../../utils/watch";
import Globe from "./Globe";
import QuickCheck from "./QuickCheck";
import WeekPlot from "./WeekPlot";
import "./watch.css";

export default function CommandCenter({ onNavigate }) {
    const recent = useRecentCves();
    const { feed, error } = useThreatFeed({ maxItems: 100, intervalMs: 60_000 });
    const [today] = useState(() => new Date().toISOString().slice(0, 10));
    const [chosen, setChosen] = useState(null);
    const view = useMemo(() => feedView(feed), [feed]);

    const hot = useMemo(() => exploited(recent.cves), [recent.cves]);
    const next = recent.cves.filter((c) => !hot.includes(c)).slice(0, 5);
    const { title, words } = situation(recent, today);
    const pick = view.hosts.find((h) => h.id === chosen);
    const target = pick?.at ?? (view.places[0] ? [view.places[0].lon, view.places[0].lat] : null);

    const cveLink = (id, children, props) => (
        <PageLink to="/cve" onNavigate={(to) => { handOff("/cve", id); onNavigate(to); }} {...props}>{children}</PageLink>
    );

    return (
        <>
            <div className="watch">
                <Globe places={view.places} target={target} />

                <section className="watch-now">
                    <h1>{title}</h1>
                    <p role="status">{words}</p>
                    {hot.length > 0 && (
                        <ul className="watch-hot">
                            {hot.slice(0, 5).map((c) => (
                                <li key={c.id}>{cveLink(c.id, <>
                                    <span className="ns-diamond" aria-hidden="true" />
                                    <b>{c.priority?.kev?.name ?? c.id}</b>
                                    <span className="watch-score">CVSS {c.score ?? "not scored"}</span>
                                    <span className="ns-quiet">{c.id}</span>
                                    {c.priority?.kev?.due_date && <em data-late={c.priority.kev.due_date < today}>due {shortDay(`${c.priority.kev.due_date}T00:00Z`)}</em>}
                                </>)}</li>
                            ))}
                        </ul>
                    )}
                    {hot.length > 5 && <p><PageLink to="/cve" onNavigate={onNavigate} className="ns-link">See {hot.length - 5} more</PageLink></p>}
                    <QuickCheck onNavigate={onNavigate} />
                </section>

                <section className="watch-feed">
                    <h2>Malware links just reported</h2>
                    {view.count > 0 ? (
                        <>
                            <p>{view.count}{view.minutes ? ` in ${view.minutes} minutes` : ""}, from URLhaus. A mark shows where a server is, not who runs it. The lit side of the globe is in daylight now.</p>
                            {view.hosts.slice(0, 6).map((h) => (
                                <button key={h.id} type="button" aria-pressed={h.id === chosen} disabled={!h.at} onClick={() => setChosen(h.id)}>
                                    <span>{h.time}</span><span>{h.host}</span><span>{h.count > 1 ? `${h.count}×` : h.country ?? "No place"}</span>
                                </button>
                            ))}
                        </>
                    ) : (
                        <p role="status">{error ? `${error} No marks are shown on the globe.` : "Asking URLhaus for the latest reports."}</p>
                    )}
                    <PageLink to="/intelligence" onNavigate={onNavigate} className="ns-link">Open live threats</PageLink>
                </section>

                <section className="watch-week">
                    <div className="watch-week-head">
                        <h2>The week’s critical and high flaws</h2>
                        <span>{recent.cves.length > 0 && `Each mark is one of ${recent.cves.length}, placed by publish time and CVSS score`}</span>
                    </div>
                    {recent.cves.length > 0
                        ? <WeekPlot cves={recent.cves} hot={hot} />
                        : <p className="ns-quiet">{recent.status === "loading" ? "Waiting for the database." : "Nothing to plot. CVE Pulse can still search by name or number."}</p>}
                </section>
            </div>

            <div className="ns-work watch-below">
                <div className="watch-two">
                    <section>
                        <h2>Recent investigations</h2>
                        <RecentScans limit={5} onNavigate={onNavigate} />
                    </section>
                    {view.types.length > 0 && (
                        <section>
                            <h2>What the reports carry</h2>
                            <p className="ns-quiet">Types in the {view.count} links</p>
                            <dl className="watch-bars">
                                {view.types.slice(0, 7).map((t) => (
                                    <div key={t.type}><dt>{t.type}</dt><dd><i style={{ width: `${(t.count / view.types[0].count) * 100}%` }} aria-hidden="true" />{t.count}</dd></div>
                                ))}
                            </dl>
                        </section>
                    )}
                </div>

                {next.length > 0 && (
                    <section>
                        <h2>Patch next</h2>
                        <p className="ns-quiet">{feedsLine(recent.feeds)?.replace(" · ", " and ")}</p>
                        <ul className="watch-next">
                            {next.map((c) => (
                                <li key={c.id}>{cveLink(c.id, <>
                                    <b>{c.id}</b>
                                    <span>{c.description}</span>
                                    <span className="ns-quiet">{tierStyle(c.priority?.tier).label}, CVSS {c.score ?? "not scored"}. {c.priority?.reasons?.[0]?.text}</span>
                                </>)}</li>
                            ))}
                        </ul>
                        <PageLink to="/cve" onNavigate={onNavigate} className="ns-link">Open CVE Pulse</PageLink>
                    </section>
                )}

                <section>
                    <h2>All tools</h2>
                    <div className="watch-tools">
                        {NAV_GROUPS.filter((g) => g.pages.length > 1).map((g) => (
                            <div key={g.id}>
                                <h3>{g.label}</h3>
                                <ul>{g.pages.map((p) => <li key={p.path}><PageLink to={p.path} onNavigate={onNavigate}><b>{p.label}</b><span>{p.desc}</span></PageLink></li>)}</ul>
                            </div>
                        ))}
                    </div>
                </section>
            </div>
        </>
    );
}
