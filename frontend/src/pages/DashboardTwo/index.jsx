// Dashboard 2: the same live information as the Command Center, told as one long
// scroll. A lock under a cloth, the state of the outside world, the sources, the tools
// in folders, and what is being attacked now. It has its own black and ice colours in every theme.

import { useRef } from "react";
import RecentScans from "../../components/Evidence/RecentScans";
import PageLink from "../../components/Shell/PageLink";
import { useMotionReduced, useSystemReducedMotion } from "../../hooks/useMotionReduced";
import { useReducedMotionPref } from "../../hooks/useLocalStorage";
import Globe from "../CommandCenter/Globe";
import { FeedList, HotList, PatchNext, TypeBars } from "../CommandCenter/Lists";
import QuickCheck from "../CommandCenter/QuickCheck";
import WeekPlot from "../CommandCenter/WeekPlot";
import { useWatch } from "../CommandCenter/useWatch";
import Folders from "./Folders";
import LiveLock from "./LiveLock";
import Readouts from "./Readouts";
import Sources from "./Sources";
import { usePointerLight } from "./usePointerLight";
import { useScrollFeel } from "./useScrollFeel";
import "./dusk.css";

function MotionSwitch() {
    const [off, toggle] = useReducedMotionPref();
    const system = useSystemReducedMotion();
    const on = !off && !system;
    return (
        <div className="d2-motion">
            <button type="button" role="switch" aria-checked={on} disabled={system} title={system ? "Your computer asks for less motion" : undefined} onClick={() => toggle()}>
                Motion <span data-on={on}><i>On</i><i>Off</i></span>
            </button>
        </div>
    );
}

export default function DashboardTwo({ onNavigate }) {
    const page = useRef(null);
    const moving = !useMotionReduced();
    const { recent, feed, error, today, view, hot, next, target, chosen, setChosen, title, words } = useWatch();
    useScrollFeel(page, moving);
    usePointerLight(page, moving);

    const toCheck = () => {
        window.scrollTo({ top: 0, behavior: moving ? "smooth" : "instant" });
        page.current.querySelector(".quick textarea, .quick .ns-btn")?.focus({ preventScroll: true });
    };

    return (
        <div ref={page} className="d2" data-moving={moving}>
            <section className="d2-hero">
                <div className="d2-glow" aria-hidden="true" />
                <LiveLock moving={moving} />
                <h1>
                    <span><i>Look under </i></span>
                    <span><i>
                        <svg viewBox="0 0 64 52" aria-hidden="true">
                            <defs><linearGradient id="d2-pile" x1="0" y1="0" x2="1" y2=".6"><stop stopColor="#46535a" /><stop offset=".5" stopColor="#1d262a" /><stop offset="1" stopColor="#3a464c" /></linearGradient></defs>
                            <path d="M32 24 62 38 32 52 2 38Z" fill="#0f3a44" />
                            <path d="M32 12 62 26 32 40 2 26Z" fill="#a5ecf5" />
                            <path d="M32 0 62 14 32 28 2 14Z" fill="url(#d2-pile)" />
                        </svg>
                        the surface{" "}
                    </i></span>
                    <span><i>before you click</i></span>
                </h1>
                <div className="d2-start">
                    <p>Paste a message, a link, an email or a command. Sentinel shows what is hiding in it, and the evidence behind its answer.</p>
                    <QuickCheck onNavigate={onNavigate} />
                </div>
                <div className="d2-foot">
                    <Readouts recent={recent} hot={hot} view={view} error={error} onNavigate={onNavigate} />
                    <MotionSwitch />
                </div>
            </section>

            <section className="d2-sources" aria-labelledby="d2-sources">
                <h2 id="d2-sources" className="d2-slide">Every answer shows its sources</h2>
                <Sources recent={recent} feed={feed} error={error} onNavigate={onNavigate} />
            </section>

            <Folders onNavigate={onNavigate} moving={moving} />

            <section className="d2-live" aria-labelledby="d2-live">
                <h2 id="d2-live" className="d2-slide">What is happening out there</h2>
                <div className="d2-tiles">
                    <section className="d2-tile d2-lean" data-tile="hot" data-alarm={hot.length > 0}>
                        <h3>{title}</h3>
                        <p role="status">{words}</p>
                        <HotList hot={hot} today={today} onNavigate={onNavigate} />
                    </section>
                    <section className="d2-tile d2-lean" data-tile="feed">
                        <div className="d2-globe"><Globe places={view.places} target={target} fit /></div>
                        <div className="watch-feed">
                            <h3>Malware links just reported</h3>
                            <FeedList view={view} error={error} chosen={chosen} onChoose={setChosen} onNavigate={onNavigate} />
                        </div>
                    </section>
                    <section className="d2-tile d2-lean watch-week" data-tile="week">
                        <div className="watch-week-head">
                            <h3>The week’s critical and high flaws</h3>
                            <span>{recent.cves.length > 0 && `Each mark is one of ${recent.cves.length}, placed by publish time and CVSS score`}</span>
                        </div>
                        {recent.cves.length > 0
                            ? <WeekPlot cves={recent.cves} hot={hot} />
                            : <p className="ns-quiet">{recent.status === "loading" ? "Waiting for the database." : "Nothing to plot. CVE Pulse can still search by name or number."}</p>}
                    </section>
                    <section className="d2-tile d2-lean" data-tile={view.types.length > 0 ? "recent" : "week"}>
                        <h3>Recent investigations</h3>
                        <RecentScans limit={5} onNavigate={onNavigate} />
                    </section>
                    {view.types.length > 0 && (
                        <section className="d2-tile d2-lean" data-tile="types">
                            <h3>What the reports carry</h3>
                            <TypeBars view={view} />
                        </section>
                    )}
                    {next.length > 0 && (
                        <section className="d2-tile d2-lean" data-tile="week">
                            <h3>Patch next</h3>
                            <PatchNext next={next} feeds={recent.feeds} onNavigate={onNavigate} />
                        </section>
                    )}
                </div>
            </section>

            <section className="d2-end">
                <div className="d2-rim" aria-hidden="true" />
                <h2>Not sure about something?</h2>
                <button type="button" className="ns-btn" onClick={toCheck}>Check it now</button>
                <PageLink to="/workspace" onNavigate={onNavigate} className="ns-link">See all tools</PageLink>
            </section>
        </div>
    );
}
