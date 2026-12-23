// How bad a flaw is against how likely it is to be attacked. The two differ,
// which is why the list below is not in score order.

import { useSize } from "../../hooks/useSize";
import { pctFloor } from "../../utils/cvePriority";
import { exploited } from "../../utils/watch";

const H = 260;

export default function UrgencyPlot({ cves, onPick }) {
    const [ref, { width: w }] = useSize();
    const phone = w < 700;
    const hot = new Set(exploited(cves));
    const dots = cves.filter((c) => c.score > 0 && typeof c.priority?.epss?.percentile === "number");
    const missing = cves.length - dots.length;
    const low = Math.min(4, ...dots.map((c) => Math.floor(c.score)));
    const [left, right, top, bottom] = [34, phone ? 12 : 24, 28, 34];
    const x = (p) => left + p * (w - left - right);
    const y = (s) => top + ((10 - s) / (10 - low)) * (H - top - bottom);
    const named = dots.filter((c) => hot.has(c)).slice(0, phone ? 0 : 6);
    // A number is written only where it covers no mark and no other number.
    const used = dots.map((c) => ({ l: x(c.priority.epss.percentile) - 8, t: y(c.score) - 8, w: 16, h: 16 }));
    const labels = named.map((c) => {
        const [cx, cy] = [x(c.priority.epss.percentile), y(c.score)];
        const spot = [[cx + 12, cy], [cx - 134, cy], [cx - 61, cy - 19], [cx - 61, cy + 20], [cx + 6, cy - 19], [cx - 128, cy - 19]].map(([l, m]) => ({ l, t: m - 8, w: 122, h: 16 }))
            .find((b) => b.l > left && b.l + b.w < w && b.t >= 0 && !used.some((u) => b.l < u.l + u.w && u.l < b.l + b.w && b.t < u.t + u.h && u.t < b.t + b.h));
        if (spot) used.push(spot);
        return spot && { c, tx: spot.l, ty: spot.t + 12 };
    }).filter(Boolean);
    return (
        <figure className="urgency">
            <div ref={ref}>
                {w > 0 && (
                    <svg width={w} height={H} role="img" aria-label={`${dots.length} flaws by CVSS score and by how likely an attack is. ${dots.filter((c) => hot.has(c)).length} are being exploited. The same flaws are listed below.`}>
                        {Array.from({ length: 10 - low + 1 }, (_, i) => low + i).filter((s) => s % 2 === 0).map((s) => (
                            <g key={s}><line x1={left} x2={w - right} y1={y(s)} y2={y(s)} stroke="var(--border)" /><text x="0" y={y(s) + 4}>{s}</text></g>
                        ))}
                        {[0, 0.25, 0.5, 0.75, 1].map((p) => <text key={p} x={x(p)} y={H - 12} textAnchor={p === 0 ? "start" : p === 1 ? "end" : "middle"}>{`${p * 100}%`}</text>)}
                        {dots.map((c) => {
                            const at = `translate(${x(c.priority.epss.percentile)} ${y(c.score)})`;
                            const tip = `${c.id}, CVSS ${c.score}, ${pctFloor(c.priority.epss.score)} chance of attack in 30 days${hot.has(c) ? ", exploited now" : ""}`;
                            return (
                                <g key={c.key ?? c.id} transform={at} onClick={() => onPick(c.key ?? c.id)} className="urgency-dot">
                                    <circle r="12" fill="transparent" />
                                    {hot.has(c) ? <path d="M0-8 8 0 0 8-8 0Z" fill="var(--red)" stroke="var(--bg-card)" strokeWidth="2" /> : <circle r="5" fill="var(--bg-card)" stroke="var(--accent)" strokeWidth="2" />}
                                    <title>{tip}</title>
                                </g>
                            );
                        })}
                        {labels.map(({ c, tx, ty }) => <text key={c.key ?? c.id} x={tx} y={ty} data-name="">{c.id}</text>)}
                    </svg>
                )}
            </div>
            <figcaption>
                Up: CVSS score, how bad it would be. Right: attack forecast, as the share of all flaws that are less likely to be attacked. {hot.size > 0 && "Red diamond: exploited now. "}{missing > 0 && `${missing} without a score or forecast ${missing === 1 ? "is" : "are"} only in the list.`}
            </figcaption>
        </figure>
    );
}
