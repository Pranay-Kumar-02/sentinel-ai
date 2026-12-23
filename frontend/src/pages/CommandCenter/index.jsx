// Command Center: one place to paste anything, then what is being attacked, where malware is being served, what
// was checked here, and what to do next. Every number comes from a live answer.

import { ArrowUpRight } from "lucide-react";
import RecentScans from "../../components/Evidence/RecentScans";
import Object3D from "../../components/Object3D";
import PageLink from "../../components/Shell/PageLink";
import { NAV_GROUPS } from "../../components/Sidebar/navigation";
import Globe from "./Globe";
import { FeedList, HotList, PatchNext, TypeBars } from "./Lists";
import QuickCheck from "./QuickCheck";
import Stage from "./Stage";
import WeekPlot from "./WeekPlot";
import { useWatch } from "./useWatch";
import "./watch.css";

const KITS = {
    analyse: { object: "easy", words: "Something was sent to you, and you want to know if it is safe." },
    recon: { object: "typosquat", words: "Find out who is behind a name, and who is copying yours." },
    exposure: { object: "cve", words: "See what attackers use now, and what to fix first." },
    records: { object: "score", words: "Look back at what was checked in this browser." },
};

export default function CommandCenter({ onNavigate }) {
    const { recent, error, today, view, hot, next, target, chosen, setChosen, title, words } = useWatch();

    return (
        <>
            <div className="open">
                <div>
                    <h1>Check it before you trust it</h1>
                    <p>Paste a message, a link, an email or a command, or add a file. Sentinel looks for the signs of a scam or an attack, and shows the words and sources behind its answer.</p>
                    <QuickCheck onNavigate={onNavigate} />
                </div>
                <Stage onNavigate={onNavigate} />
            </div>

            <section className="kits">
                <h2>A tool for every doubt</h2>
                <ul>
                    {NAV_GROUPS.filter((g) => KITS[g.id]).map((g) => (
                        <li key={g.id} className="kit">
                            <div className="kit-top"><Object3D name={KITS[g.id].object} sizes="210px" /></div>
                            <h3>{g.label}</h3>
                            <p>{KITS[g.id].words}</p>
                            <ul>{g.pages.map((p) => <li key={p.path}><PageLink to={p.path} onNavigate={onNavigate} title={p.desc}>{p.label}<ArrowUpRight size={16} aria-hidden="true" /></PageLink></li>)}</ul>
                        </li>
                    ))}
                </ul>
            </section>

            <div className="watch">
                <Globe places={view.places} target={target} />

                <section className="watch-now">
                    <h2 className="watch-title">{title}</h2>
                    <p role="status">{words}</p>
                    <HotList hot={hot} today={today} onNavigate={onNavigate} />
                </section>

                <section className="watch-feed">
                    <h2>Malware links just reported</h2>
                    <FeedList view={view} error={error} chosen={chosen} onChoose={setChosen} onNavigate={onNavigate} />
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
                            <TypeBars view={view} />
                        </section>
                    )}
                </div>

                {next.length > 0 && (
                    <section>
                        <h2>Patch next</h2>
                        <PatchNext next={next} feeds={recent.feeds} onNavigate={onNavigate} />
                    </section>
                )}
            </div>
        </>
    );
}
