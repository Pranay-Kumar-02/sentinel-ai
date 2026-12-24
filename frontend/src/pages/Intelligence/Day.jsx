// The last 24 hours of the decoy network in numbers: when, from where, at what and how.

import PageLink from "../../components/Shell/PageLink";
import { useState } from "react";
import { useSize } from "../../hooks/useSize";
import { number, serviceName } from "../../utils/attacks";
import { handOff } from "../../utils/handoff";
import { countryName } from "../../utils/watch";

const H = 190, FOOT = 26, HEAD = 22;
const hour = (t) => `${String(new Date(t * 1000).getUTCHours()).padStart(2, "0")}:00`;
const nice = (n) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, n))); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= n); };
const short = (n) => (n >= 1000 ? `${number(Math.round(n / 100) / 10)}k` : number(n));

/** One bar for each hour. The last one is still running, so it is only outlined. */
function Hours({ hours }) {
    const [ref, { width: w }] = useSize(), [on, setOn] = useState(null);
    const list = hours.slice(-24), top = nice(Math.max(1, ...list.map((h) => h.n))), left = 46, step = (w - left) / Math.max(1, list.length), y = (n) => HEAD + (1 - n / top) * (H - HEAD - FOOT), every = step < 26 ? 6 : 3;
    const best = list.slice(0, -1).reduce((a, b) => (!a || b.n > a.n ? b : a), null), shown = on ?? list.indexOf(best);
    return (
        <div ref={ref} className="day-hours">
            {w > 0 && (
                <svg width={w} height={H} role="img" aria-label={`Events in each hour: ${list.map((h) => `${hour(h.t)} ${number(h.n)}`).join(", ")}`} onPointerLeave={() => setOn(null)}>
                    {[0, 0.5, 1].map((k) => <g key={k}><line x1={left} x2={w} y1={y(top * k)} y2={y(top * k)} stroke="var(--border)" /><text x={left - 10} y={y(top * k) + 4} textAnchor="end">{short(top * k)}</text></g>)}
                    {list.map((h, i) => {
                        const x = left + i * step, wide = Math.max(3, Math.min(26, step - 4)), tall = Math.max(1, y(0) - y(h.n)), r = Math.min(4, wide / 2, tall), last = i === list.length - 1, bx = x + (step - wide) / 2;
                        return (
                            <g key={h.t} onPointerEnter={() => setOn(i)}>
                                <rect x={x} y="0" width={step} height={H} fill="transparent" />
                                <path d={`M${bx} ${y(0)}V${y(h.n) + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z`} data-on={shown === i} data-running={last || undefined} />
                                {new Date(h.t * 1000).getUTCHours() % every === 0 && <text x={x + step / 2} y={H - 6} textAnchor="middle">{hour(h.t)}</text>}
                            </g>
                        );
                    })}
                    {list[shown] && <text data-value="" x={Math.max(left + 60, Math.min(w - 62, left + (shown + 0.5) * step))} y={Math.max(13, y(list[shown].n) - 8)} textAnchor="middle">{hour(list[shown].t)}, {number(list[shown].n)}{shown === list.length - 1 ? " so far" : ""}</text>}
                </svg>
            )}
        </div>
    );
}

function Ranked({ title, list, name, note, children }) {
    if (!list) return <section><h2>{title}</h2><p className="ns-quiet">This part did not answer. It is asked again within a few minutes.</p></section>;
    return (
        <section>
            <h2>{title}</h2>
            {list.length === 0 && <p className="ns-quiet">Nothing was counted.</p>}
            <ul className="intel-kinds">
                {list.slice(0, 8).map((r) => <li key={r.key}><b>{name(r)}</b><span>{number(r.n)}</span><i style={{ width: `${(r.n / list[0].n) * 100}%` }} aria-hidden="true" />{note?.(r)}</li>)}
            </ul>
            {children}
        </section>
    );
}

export default function Day({ day, error, onNavigate }) {
    if (!day) return error ? <section><h2>The last 24 hours</h2><p className="ns-quiet">{error} The counts are asked for again every five minutes.</p></section> : null;
    const flaws = day.cves?.filter((c) => c.kev) ?? [];
    return (
        <>
            {day.hours?.length > 1 && (
                <section>
                    <div className="ns-title-row"><h2>The last 24 hours</h2><span className="ns-quiet">Events in each hour, UTC</span></div>
                    <Hours hours={day.hours} />
                </section>
            )}
            <div className="day-three">
                <Ranked title="Where it comes from" list={day.countries} name={(r) => countryName(r.key)} note={(r) => r.addresses > 0 && <p>{number(r.addresses)} addresses</p>} />
                <Ranked title="What it is aimed at" list={day.services} name={(r) => serviceName(r.key)} note={(r) => r.addresses > 0 && <p>{number(r.addresses)} addresses</p>} />
                <Ranked title="How it is done" list={day.techniques} name={(r) => r.name ?? r.key} note={(r) => <p>MITRE {r.key}</p>} />
            </div>
            {flaws.length > 0 && (
                <section>
                    <h2>Known flaws tried on the decoys today</h2>
                    <p className="ns-quiet day-lede">All of them are on CISA’s list of flaws used in real attacks. If you run one of these products, check that it is patched.</p>
                    <ul className="day-flaws">
                        {flaws.map((c) => <li key={c.key}><PageLink to="/cve" className="ns-link" onNavigate={(to) => { handOff("/cve", c.key); onNavigate(to); }}>{c.key}</PageLink><span>{number(c.n)} {c.n === 1 ? "try" : "tries"}{c.addresses > 0 && ` from ${number(c.addresses)} ${c.addresses === 1 ? "address" : "addresses"}`}</span></li>)}
                    </ul>
                </section>
            )}
        </>
    );
}
