// The time that is left, in large figures. A figure that changes slides in from below.

import { useLayoutEffect, useRef } from "react";
import { motion } from "../../motion/scroll";
import { countdown, span } from "../../utils/incidentClock";

function Figure({ c }) {
    const box = useRef(null), shown = useRef(c);
    useLayoutEffect(() => {
        if (shown.current === c) return;
        shown.current = c;
        motion.moves?.figureIn(box.current);
    }, [c]);
    return <i data-sign={/\d/.test(c) ? undefined : ""}><b ref={box}>{c}</b></i>;
}

/** Hidden from screen readers, which would read it every second. The due time stands beside it in words. */
export default function Countdown({ ms }) {
    const late = ms < 0;
    return <div className="inc-count" data-late={late || undefined} aria-hidden="true">{[...(late ? `${span(ms)} late` : countdown(ms))].map((c, i) => <Figure key={i} c={c} />)}</div>;
}
