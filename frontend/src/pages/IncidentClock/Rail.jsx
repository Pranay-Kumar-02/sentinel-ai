// All deadlines on one line of time, a lane for each law. The first hours take more room
// than the last weeks, so the marks above the lanes carry their times.

import { useLayoutEffect, useRef } from "react";
import { motion } from "../../motion/scroll";
import { cap, moment } from "../../utils/incidentClock";

const HOUR = 3_600_000;
const MARKS = [[0, ""], [6, "6 hours"], [24, "1 day"], [72, "3 days"], [168, "1 week"], [336, "2 weeks"], [744, "1 month"], [1488, "2 months"], [2976, "4 months"], [8760, "1 year"]];

export default function Rail({ duties, aware, now }) {
    const box = useRef(null);
    useLayoutEffect(() => motion.moves?.railIn(box.current), []);

    const dated = duties.flatMap((d) => d.steps.filter((s) => s.at));
    const last = Math.max(24 * HOUR, ...dated.map((s) => s.at - aware)) / HOUR;
    const end = MARKS.findIndex(([h]) => h >= last - 0.01), marks = MARKS.slice(0, (end < 0 ? MARKS.length - 1 : end) + 1);
    /** Where a moment stands, from 0 to 100. */
    const at = (t) => {
        const h = Math.max(0, (t - aware) / HOUR), i = marks.findIndex(([m], k) => k > 0 && h <= m);
        if (i < 0) return 100;
        const [a] = marks[i - 1], [b] = marks[i];
        return ((i - 1 + (h - a) / (b - a)) / (marks.length - 1)) * 100;
    };
    const here = at(now), next = Math.min(...dated.filter((s) => !s.sent && s.at > now).map((s) => s.at));
    return (
        <section>
            <h2>The line of deadlines</h2>
            <div ref={box} className="inc-rail" style={{ "--now": `${here}%` }} role="img" aria-label={`Noticed ${moment(aware)}. ${dated.length} dated ${dated.length === 1 ? "report" : "reports"}. Every date is listed below.`}>
                <div className="inc-axis"><span /><div>{marks.map(([h, name], i) => name && <i key={h} style={{ left: `${(i / (marks.length - 1)) * 100}%` }}>{name}</i>)}</div></div>
                {duties.map((d) => {
                    const own = d.steps.filter((s) => s.at);
                    return (
                        <div key={d.id} className="inc-lane">
                            <span>{cap(d.short ?? d.to)}<small>{d.place}</small></span>
                            <div style={{ "--end": `${own.length ? at(Math.max(...own.map((s) => s.at))) : 0}%` }}>
                                {marks.slice(1).map(([h], i) => <u key={h} style={{ left: `${((i + 1) / (marks.length - 1)) * 100}%` }} />)}
                                <s /><s className="inc-run" />
                                {own.map((s) => <b key={s.id} title={`${s.name}, ${moment(s.at)}`} data-state={s.sent ? "sent" : s.at < now ? "late" : s.at === next ? "next" : "open"} style={{ left: `${at(s.at)}%` }} />)}
                            </div>
                        </div>
                    );
                })}
                <div className="inc-now"><span /><div><em style={{ left: "var(--now)" }}><span data-side={here > 86 ? "left" : here < 8 ? "right" : undefined}>Now</span></em></div></div>
            </div>
            <p className="inc-key"><span><b data-state="next" />Next</span><span><b data-state="open" />Open</span><span><b data-state="late" />Late</span><span><b data-state="sent" />Sent</span></p>
        </section>
    );
}
