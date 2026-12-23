// The lists on the home pages: flaws used in attacks, malware links, their types, and what to patch next.

import PageLink from "../../components/Shell/PageLink";
import { feedsLine, tierStyle } from "../../utils/cvePriority";
import { handOff } from "../../utils/handoff";
import { minutesText, shortDay } from "../../utils/watch";
import "./watch.css";

function CveLink({ id, onNavigate, children }) {
    return <PageLink to="/cve" onNavigate={(to) => { handOff("/cve", id); onNavigate(to); }}>{children}</PageLink>;
}

export function HotList({ hot, today, onNavigate }) {
    return (
        <>
            {hot.length > 0 && (
                <ul className="watch-hot">
                    {hot.slice(0, 5).map((c) => (
                        <li key={c.id}><CveLink id={c.id} onNavigate={onNavigate}>
                            <span className="ns-diamond" aria-hidden="true" />
                            <b>{c.priority?.kev?.name ?? c.id}</b>
                            <span className="watch-score">CVSS {c.score ?? "not scored"}</span>
                            {c.priority?.kev?.name && <span className="ns-quiet">{c.id}</span>}
                            {c.priority?.kev?.due_date && <em data-late={c.priority.kev.due_date < today}>due {shortDay(`${c.priority.kev.due_date}T00:00Z`)}</em>}
                        </CveLink></li>
                    ))}
                </ul>
            )}
            {hot.length > 5 && <p><PageLink to="/cve" onNavigate={onNavigate} className="ns-link">See {hot.length - 5} more</PageLink></p>}
        </>
    );
}

export function FeedList({ view, error, chosen, onChoose, onNavigate }) {
    return (
        <>
            {view.count > 0 ? (
                <>
                    <p>{view.count}{view.minutes ? ` in ${minutesText(view.minutes)}` : ""}, from URLhaus. A mark shows where a server is, not who runs it. The lit side of the globe is in daylight now.</p>
                    {view.hosts.slice(0, 6).map((h) => (
                        <button key={h.id} type="button" aria-pressed={h.id === chosen} disabled={!h.at} onClick={() => onChoose(h.id)}>
                            <span>{h.time}</span><span>{h.host}</span><span>{h.count > 1 ? `${h.count}×` : h.country ?? "No place"}</span>
                        </button>
                    ))}
                </>
            ) : (
                <p role="status">{error ? `${error} No marks are shown on the globe.` : "Asking URLhaus for the latest reports."}</p>
            )}
            <PageLink to="/intelligence" onNavigate={onNavigate} className="ns-link">Open live threats</PageLink>
        </>
    );
}

export function TypeBars({ view }) {
    return (
        <>
            <p className="ns-quiet">Types in the {view.count} links</p>
            <dl className="watch-bars">
                {view.types.slice(0, 7).map((t) => (
                    <div key={t.type}><dt>{t.type}</dt><dd><i style={{ width: `${(t.count / view.types[0].count) * 100}%` }} aria-hidden="true" />{t.count}</dd></div>
                ))}
            </dl>
        </>
    );
}

export function PatchNext({ next, feeds, onNavigate }) {
    return (
        <>
            <p className="ns-quiet">{feedsLine(feeds)?.replace(" · ", " and ")}</p>
            <ul className="watch-next">
                {next.map((c) => (
                    <li key={c.id}><CveLink id={c.id} onNavigate={onNavigate}>
                        <b>{c.id}</b>
                        <span>{c.description}</span>
                        <span className="ns-quiet">{tierStyle(c.priority?.tier).label}, CVSS {c.score ?? "not scored"}. {c.priority?.reasons?.[0]?.text}</span>
                    </CveLink></li>
                ))}
            </ul>
            <PageLink to="/cve" onNavigate={onNavigate} className="ns-link">Open CVE Pulse</PageLink>
        </>
    );
}
