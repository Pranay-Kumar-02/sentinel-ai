// The last 7 days of critical and high flaws, by publish time and score.

import { useState } from "react";
import { useSize } from "../../hooks/useSize";
import { shortDay, utcTime } from "../../utils/watch";

const DAY = 86_400_000;
const H = 150;

export default function WeekPlot({ cves, hot }) {
    const [ref, { width: w }] = useSize();
    const [now] = useState(() => Date.now());
    const phone = w < 700;
    const right = phone ? 14 : 250;

    const plotted = cves.map((c) => ({ c, t: utcTime(c.published) })).filter(({ c, t }) => t !== null && typeof c.score === "number");
    const due = (c) => (c.priority?.kev?.due_date ? Date.parse(`${c.priority.kev.due_date}T00:00Z`) : null);
    const start = Math.min(now - 7 * DAY, ...plotted.map((p) => p.t));
    const end = Math.max(now, ...hot.map((c) => due(c) ?? 0));
    const x = (t) => 36 + ((t - start) / (end - start)) * (w - 36 - right);
    const y = (score) => 10 + ((10 - Math.max(5, score)) / 5) * (H - 34);
    const days = [];
    for (let t = Math.ceil(start / DAY) * DAY; t <= end; t += DAY) days.push(t);
    const every = Math.ceil(days.length / (phone ? 4 : 10));
    const named = [...hot].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 4); // top to bottom, so lines do not cross

    return (
        <div ref={ref}>
            {w > 0 && (
                <svg width={w} height={H + 4} role="img" aria-label={`${plotted.length} flaws by publish time and CVSS score. ${hot.length} known to be exploited.`}>
                    {[10, 8, 6].map((v) => (
                        <g key={v}>
                            <line x1="36" x2={w - right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
                            <text x="0" y={y(v) + 4}>{v}</text>
                        </g>
                    ))}
                    {days.filter((_, i) => i % every === 0).map((t) => <text key={t} x={x(t)} y={H} textAnchor="middle">{shortDay(t)}</text>)}
                    {plotted.filter(({ c }) => !hot.includes(c)).map(({ c, t }) => (
                        <circle key={c.id} cx={x(t)} cy={y(c.score)} r="5" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2"><title>{`${c.id}, CVSS ${c.score}`}</title></circle>
                    ))}
                    {plotted.filter(({ c }) => hot.includes(c)).map(({ c, t }) => {
                        const i = named.indexOf(c);
                        const label = 8 + i * 22;
                        const [a, b, h] = [x(t), due(c) ? x(due(c)) : x(t), y(c.score)];
                        const lead = phone || i < 0 ? "" : `H${w - right - 10}L${w - right + 8} ${label}H${w - right + 16}`;
                        return (
                            <g key={c.id}>
                                <path d={`M${a} ${h}H${b}${lead}`} fill="none" stroke="var(--red)" strokeWidth="1.5" />
                                {due(c) && <line x1={b} x2={b} y1={h - 5} y2={h + 5} stroke="var(--red)" strokeWidth="2" />}
                                <path transform={`translate(${a} ${h})`} d="M0-8 8 0 0 8-8 0Z" fill="var(--red)" stroke="var(--bg)" strokeWidth="2"><title>{`${c.id}, CVSS ${c.score}, exploited`}</title></path>
                                {!phone && i >= 0 && <text data-name="" x={w - right + 22} y={label + 4}>{c.id}</text>}
                            </g>
                        );
                    })}
                    {!phone && <text x={w - right + 22} y={H - 28}>Diamond: exploited now</text>}
                    {!phone && <text x={w - right + 22} y={H - 10}>Bar: date to fix by</text>}
                </svg>
            )}
        </div>
    );
}
