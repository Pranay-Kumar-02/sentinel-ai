// Learn: spot the fake, then eleven short lessons at four levels.

import { useEffect, useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import VerdictMark from "../../components/Evidence/VerdictMark";
import Lesson, { Levels } from "./Lesson";
import SpotTheFake from "./SpotTheFake";
import { TIERS, TOPICS, getLearnProgress, getSelectedTier, setSelectedTier } from "./learnContent";
import "./learn.css";

const fromHash = () => TOPICS.find((t) => `#${t.id}` === window.location.hash)?.id ?? null;
const levelName = (id) => TIERS.find((t) => t.id === id)?.label ?? id;

export default function Learn({ onNavigate }) {
    const [tier, setTier] = useState(() => { const t = getSelectedTier(); return TIERS.some((x) => x.id === t) ? t : "beginner"; });
    const [open, setOpen] = useState(fromHash);
    const [progress, setProgress] = useState(getLearnProgress);

    // A lesson has its own address, so Back returns to the list.
    useEffect(() => {
        const read = () => setOpen(fromHash());
        window.addEventListener("popstate", read);
        return () => window.removeEventListener("popstate", read);
    }, []);
    const show = (id) => {
        window.history.pushState(window.history.state, "", id ? `#${id}` : window.location.pathname);
        setOpen(id);
        window.scrollTo(0, 0);
        document.getElementById("main")?.focus();
    };
    const chooseTier = (t) => { setSelectedTier(t); setTier(t); };

    const at = TOPICS.findIndex((t) => t.id === open);
    if (at >= 0) {
        return <Lesson key={open} topic={TOPICS[at]} next={TOPICS[at + 1]} tier={tier} onTier={chooseTier} onOpen={show} onClose={() => show(null)} onDone={() => setProgress(getLearnProgress())} onNavigate={onNavigate} />;
    }
    const done = TOPICS.filter((t) => progress[t.id]?.completed).length;
    return (
        <>
            <VerdictHead scale={false} title="Learn the tricks before they reach you">
                <p>{done === 0 ? `${TOPICS.length} short lessons, each with a few questions.` : `${done} of ${TOPICS.length} lessons finished.`} Your progress stays in this browser.</p>
            </VerdictHead>
            <div className="ns-work">
                <section>
                    <h2>Real or fake?</h2>
                    <SpotTheFake />
                </section>
                <section>
                    <h2>Lessons</h2>
                    <Levels tier={tier} onTier={chooseTier} />
                    <ul className="learn-list">
                        {TOPICS.map((t) => {
                            const p = progress[t.id];
                            return (
                                <li key={t.id}>
                                    <a href={`#${t.id}`} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); show(t.id); }}>
                                        <b>{t.title}</b>
                                        <span>{t.summary}</span>
                                        {p?.completed && <span className="learn-done"><VerdictMark verdict="SAFE" size={13} />Finished, {p.score} of {p.total} ({levelName(p.tier)})</span>}
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            </div>
        </>
    );
}
