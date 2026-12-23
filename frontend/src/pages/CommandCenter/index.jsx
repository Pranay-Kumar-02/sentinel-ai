// Command Center: the home page. One lock is uncovered, taken apart into its layers (the tools), flown
// through to the world outside (live reports), and shut again. Every number is a live answer.

import { useRef, useState } from "react";
import RecentScans from "../../components/Evidence/RecentScans";
import PageLink from "../../components/Shell/PageLink";
import { useMotionReduced, useSystemReducedMotion } from "../../hooks/useMotionReduced";
import { useReducedMotionPref } from "../../hooks/useLocalStorage";
import Globe from "./Globe";
import { FeedList, HotList, PatchNext, TypeBars } from "./Lists";
import QuickCheck from "./QuickCheck";
import WeekPlot from "./WeekPlot";
import { useWatch } from "./useWatch";
import Chapters from "./Chapters";
import Rail from "./Rail";
import Readouts from "./Readouts";
import Sources from "./Sources";
import { STILLS } from "./stills";
import { usePointerLight } from "./usePointerLight";
import World from "./World";
import { gsap, useGSAP } from "../../motion/clock";
import { scrollPage } from "../../motion/scroll";
import { useReveal } from "../../motion/useReveal";
import "./home.css";
import "./story.css";

const drawable = () => { try { const g = document.createElement("canvas").getContext("webgl2"); g?.getExtension("WEBGL_lose_context")?.loseContext(); return Boolean(g); } catch { return false; } };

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

export default function CommandCenter({ onNavigate }) {
    const page = useRef(null);
    const moving = !useMotionReduced();
    const [able] = useState(drawable);
    const [world, setWorld] = useState("building");
    // live: the drawn scene. Otherwise the same story in still pictures.
    const live = moving && able && world !== "failed";
    const { recent, feed, error, today, view, hot, next, target, chosen, setChosen, title, words } = useWatch();
    usePointerLight(page, moving);
    useReveal(page, moving);
    useGSAP(() => { if (moving) gsap.from(".d2-hero h1 i", { yPercent: 110, rotate: 4, duration: 1.1, ease: "power4.out", stagger: 0.09 }); }, { scope: page, dependencies: [moving], revertOnUpdate: true });

    const toCheck = () => {
        scrollPage(0, { instant: !moving });
        page.current.querySelector(".quick textarea, .quick .ns-btn")?.focus({ preventScroll: true });
    };

    return (
        <div ref={page} className="d2" data-moving={moving} data-live={live}>
            {live && <World page={page} places={view.places} target={target} onState={setWorld} />}
            <Rail moving={moving} />
            <section id="top" tabIndex={-1} className="d2-hero" data-scene="hero">
                {!live && <div className="d2-glow" aria-hidden="true" />}
                <div className="d2-scene" data-state={live ? world : "failed"} aria-hidden="true">{!live && <img src={STILLS.hero} alt="" width="1200" height="1000" draggable="false" />}</div>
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

            <Chapters onNavigate={onNavigate} />

            {live && <div className="d3-through" data-scene="through" aria-hidden="true" />}

            <section id="world" tabIndex={-1} className="d3-globe" data-scene="world" aria-labelledby="d3-world">
                {!live && <div className="d2-globe"><Globe places={view.places} target={target} fit /></div>}
                <div className="d3-hold">
                    <div className="d3-text">
                        <h2 id="d3-world" data-rise>What is happening out there</h2>
                        {live && view.places.length > 0 && <p className="sr-only">Servers in the latest reports: {view.places.map((p) => `${p.count} in ${p.name}`).join(", ")}.</p>}
                        <div className="watch-feed">
                            <h3>Malware links just reported</h3>
                            <FeedList view={view} error={error} chosen={chosen} onChoose={setChosen} onNavigate={onNavigate} />
                        </div>
                    </div>
                </div>
            </section>

            <div className="d3-sheet" data-scene="lists">
            <section id="lists" tabIndex={-1} className="d2-live" aria-labelledby="d2-live">
                <h2 id="d2-live" data-rise>What to fix, and what you checked</h2>
                <div className="d2-tiles" data-rows>
                    <section className="d2-tile" data-tile="hot" data-alarm={hot.length > 0}>
                        <h3>{title}</h3>
                        <p role="status">{words}</p>
                        <HotList hot={hot} today={today} onNavigate={onNavigate} />
                    </section>
                    <section className="d2-tile" data-tile="recent">
                        <h3>Recent investigations</h3>
                        <RecentScans limit={5} onNavigate={onNavigate} />
                    </section>
                    <section className="d2-tile watch-week" data-tile="week">
                        <div className="watch-week-head">
                            <h3>The week’s critical and high flaws</h3>
                            <span>{recent.cves.length > 0 && `Each mark is one of ${recent.cves.length}, placed by publish time and CVSS score`}</span>
                        </div>
                        {recent.cves.length > 0
                            ? <WeekPlot cves={recent.cves} hot={hot} />
                            : <p className="ns-quiet">{recent.status === "loading" ? "Waiting for the database." : "Nothing to plot. CVE Pulse can still search by name or number."}</p>}
                    </section>
                    {view.types.length > 0 && (
                        <section className="d2-tile" data-tile="types">
                            <h3>What the reports carry</h3>
                            <TypeBars view={view} />
                        </section>
                    )}
                    {next.length > 0 && (
                        <section className="d2-tile" data-tile={view.types.length > 0 ? "recent" : "week"}>
                            <h3>Patch next</h3>
                            <PatchNext next={next} feeds={recent.feeds} onNavigate={onNavigate} />
                        </section>
                    )}
                </div>
            </section>

            <section id="sources" tabIndex={-1} className="d2-sources" aria-labelledby="d2-sources">
                <h2 id="d2-sources" data-rise>Every answer shows its sources</h2>
                <Sources recent={recent} feed={feed} error={error} onNavigate={onNavigate} />
            </section>
            </div>

            <section className="d3-end" data-scene="end">
                <img className="d3-still" src={STILLS.end} alt="" width="1200" height="1000" loading="lazy" decoding="async" draggable="false" />
                <div className="d3-hold">
                    <h2 data-rise>Not sure about something?</h2>
                    <button type="button" className="ns-btn" onClick={toCheck}>Check it now</button>
                    <PageLink to="/workspace" onNavigate={onNavigate} className="ns-link">See all tools</PageLink>
                </div>
            </section>
        </div>
    );
}
