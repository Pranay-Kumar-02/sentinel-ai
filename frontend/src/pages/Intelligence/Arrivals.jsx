// When the reports arrived, one line for each malware tag.

import { useSize } from "../../hooks/useSize";
import { arrivals } from "../../utils/feedReport";
import { shortDay } from "../../utils/watch";

const ROW = 38;
const clock = (t) => new Date(t).toISOString().slice(11, 16);

export default function Arrivals({ items }) {
    const [ref, { width: w }] = useSize();
    const phone = w < 700;
    const left = phone ? 122 : 170;
    const plot = arrivals(items, w - left - 24);
    const rows = plot?.rows.slice(0, 8) ?? [];
    const x = (t) => left + ((t - plot.start) / (plot.end - plot.start)) * (w - left - 24);
    const days = plot && plot.slot >= 1440 * 60_000;
    const h = rows.length * ROW + 30;
    const cut = (s) => (phone && s.length > 13 ? `${s.slice(0, 12)}…` : s.length > 22 ? `${s.slice(0, 21)}…` : s);
    return (
        <div ref={ref} className="intel-times">
            {plot && w > 0 && (
                <svg width={w} height={h} role="img" aria-label={rows.map((r) => `${r.type}: ${r.total}, ${[...r.slots].sort((a, b) => a.from - b.from).map((s) => `${s.n} from ${clock(s.from)}`).join(", ")}`).join(". ")}>
                    {rows.map((r, i) => {
                        const y = i * ROW + 19;
                        return (
                            <g key={r.type}>
                                <text x="0" y={y + 4} data-name="">{cut(r.type)}</text>
                                <line x1={left} x2={w} y1={y} y2={y} stroke="var(--border)" />
                                {r.slots.map((s) => {
                                    const size = Math.min(17, s.n === 1 ? 5 : 8 + Math.sqrt(s.n) * 1.9);
                                    return (
                                        <g key={s.t}>
                                            <circle cx={x(s.t)} cy={y} r={size} fill="var(--accent)" stroke="var(--bg-card)" strokeWidth="2"><title>{`${r.type}: ${s.n} from ${clock(s.from)} UTC`}</title></circle>
                                            {s.n > 1 && <text x={x(s.t)} y={y + 4} textAnchor="middle" data-in="">{s.n}</text>}
                                        </g>
                                    );
                                })}
                            </g>
                        );
                    })}
                    {plot.ticks.map((t) => <text key={t} x={Math.min(x(t), w - 18)} y={h - 4} textAnchor="middle">{days ? shortDay(t) : clock(t)}</text>)}
                </svg>
            )}
            {plot && plot.rows.length > rows.length && <p className="ns-faint">{plot.rows.length - rows.length} more tags are in the table.</p>}
        </div>
    );
}
