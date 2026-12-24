// The parts of the long page as links, so nobody has to scroll through all of it.

import { useEffect, useState } from "react";
import { scrollPage } from "../../motion/scroll";
import { TOOL_GROUPS } from "../Workspace/tools";

const STOPS = [["top", "Start"], ["tools", "Open the shield"], ...TOOL_GROUPS.map((g) => [g.id, g.label]), ["world", "Live reports"], ["lists", "This week"], ["sources", "Sources"]];

export default function Rail({ moving }) {
    const [now, setNow] = useState("top");
    useEffect(() => {
        const seen = new IntersectionObserver((list) => list.forEach((e) => { if (e.isIntersecting) setNow(e.target.id); }), { rootMargin: "-50% 0px -50% 0px" });
        for (const [id] of STOPS) { const el = document.getElementById(id); if (el) seen.observe(el); }
        return () => seen.disconnect();
    }, []);
    const go = (e, id) => {
        const el = document.getElementById(id);
        if (!el || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        scrollPage(id === "top" ? 0 : el, { instant: !moving });
        el.focus({ preventScroll: true });
    };
    return (
        <nav className="d3-rail" aria-label="On this page">
            {STOPS.map(([id, words]) => <a key={id} href={`#${id}`} aria-current={now === id ? "true" : undefined} onClick={(e) => go(e, id)}><span>{words}</span></a>)}
        </nav>
    );
}
