// All tools on one page: what each one answers and where its data comes from.

import { useRef } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import Object3D from "../../components/Object3D";
import PageLink from "../../components/Shell/PageLink";
import { useMotionReduced } from "../../hooks/useMotionReduced";
import { useReveal } from "../../motion/useReveal";
import { LIVE_TOOLS, PLANNED, TOOL_GROUPS } from "./tools";
import "./workspace.css";

export default function Workspace({ onNavigate }) {
    const work = useRef(null);
    useReveal(work, !useMotionReduced());
    return (
        <>
            <VerdictHead scale={false} title="All tools">
                <p>{LIVE_TOOLS.length} tools, each with the sources it uses.<span className="tools-key"> Press Ctrl K to open any of them from anywhere.</span></p>
            </VerdictHead>
            <div ref={work} className="ns-work">
                {TOOL_GROUPS.map((g) => (
                    <section key={g.id}>
                        <h2>{g.label}</h2>
                        <ul className="tool-cards" data-rows>
                            {g.tools.map((t) => (
                                <li key={t.path}><PageLink to={t.path} onNavigate={onNavigate}>
                                    <div><Object3D name={t.path.slice(1)} /></div>
                                    <b>{t.name}</b><span>{t.desc}</span><small>{t.source}</small>
                                </PageLink></li>
                            ))}
                        </ul>
                    </section>
                ))}
                <section>
                    <h2>Planned, not built yet</h2>
                    <ul className="tools-list">{PLANNED.map((t) => <li key={t.name}><div><b>{t.name}</b><span>{t.desc}</span></div></li>)}</ul>
                </section>
            </div>
        </>
    );
}
