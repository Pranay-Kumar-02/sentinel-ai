// The head of a result. The verdict is a place on a horizon, and the horizon is
// the edge of the work below it. Without a verdict, the three places are empty.

import { useContext } from "react";
import { useSize } from "../../hooks/useSize";
import { useSite } from "../../site";
import Object3D from "../Object3D";
import { PageObject } from "../Object3D/page";
import LampHead from "./LampHead";
import { VERDICT } from "./verdicts";
import "./evidence.css";

const WIDE = { SAFE: 0.56, SUSPICIOUS: 0.74, DANGEROUS: 0.91 };
const PHONE = { SAFE: 0.14, SUSPICIOUS: 0.5, DANGEROUS: 0.84 };

function Horizon({ verdict, scale, width: w, height: h }) {
    const phone = w < 1000;
    const stops = phone ? PHONE : WIDE;
    const cx = phone ? w / 2 : w * 0.74;
    const far = Math.max(cx, w - cx);
    const peak = phone ? h - 46 : h - 104;
    const radius = (far * far) / (2 * (h - 6 - peak));
    const y = (x) => peak + (x - cx) ** 2 / (2 * radius);
    const arc = (a, b) => Array.from({ length: 61 }, (_, i) => {
        const x = a + ((b - a) * i) / 60;
        return `${i ? "L" : "M"}${x.toFixed(1)} ${y(x).toFixed(1)}`;
    }).join("");

    const v = VERDICT[verdict];
    const at = v?.stop ? stops[v.stop] * w : null;
    const span = w * (phone ? 0.13 : 0.08);
    return (
        <svg className="ns-horizon" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role={scale ? "img" : undefined} aria-hidden={scale ? undefined : true} aria-label={!scale ? undefined : at === null ? "Verdict scale: safe, suspicious, dangerous. No verdict yet." : `Verdict scale: ${v.word}`}>
            {at !== null && (
                <g key={verdict} className="ns-horizon-glow">
                    <radialGradient id="ns-sky" gradientUnits="userSpaceOnUse" cx={at} cy={y(at)} r={phone ? 200 : 460}>
                        <stop stopColor={v.tone} stopOpacity="0.3" />
                        <stop offset="0.35" stopColor={v.tone} stopOpacity="0.1" />
                        <stop offset="1" stopColor={v.tone} stopOpacity="0" />
                    </radialGradient>
                    <rect width={w} height={h} fill="url(#ns-sky)" />
                </g>
            )}
            <path d={`${arc(0, w)}V${h}H0Z`} fill="var(--bg-card)" />
            <path d={arc(0, w)} fill="none" stroke="var(--control)" />
            {at !== null && <path d={arc(Math.max(0, at - span), Math.min(w, at + span))} fill="none" stroke={v.tone} strokeWidth="5" strokeLinecap="round" />}
            {scale && Object.entries(stops).map(([name, f]) => {
                const on = v?.stop === name;
                return (
                    <g key={name}>
                        <line x1={f * w} x2={f * w} y1={y(f * w) - (on ? 16 : 8)} y2={y(f * w)} stroke={on ? v.tone : "var(--control)"} strokeWidth={on ? 2 : 1} />
                        <text x={f * w} y={y(f * w) - (on ? 46 : 18)} textAnchor="middle" data-on={on}>{on ? v.word : VERDICT[name].word}</text>
                    </g>
                );
            })}
            {at !== null && (
                <g className="ns-horizon-mark" style={{ "--from": `${(phone ? 0.5 : 0.74) * w - at}px` }}>
                    <path transform={`translate(${at} ${y(at) - 28})`} d={v.d} fill={v.tone} />
                </g>
            )}
        </svg>
    );
}

function HorizonHead({ verdict, scale, object, title, children }) {
    const [ref, { width, height }] = useSize();
    return (
        <section className="ns-head" ref={ref} data-object={object ? "" : undefined}>
            {width > 0 && <Horizon verdict={verdict} scale={scale && !object} width={width} height={height} />}
            {object && <div className="ns-head-object"><Object3D key={object} name={object} sizes="(max-width: 1000px) 190px, 400px" eager /></div>}
            <div className="ns-head-words" aria-live="polite">
                <h1>{title}</h1>
                {children}
            </div>
        </section>
    );
}

export default function VerdictHead({ verdict = null, scale = true, ...rest }) {
    // The page's object stands here until a verdict takes its place.
    const object = useContext(PageObject);
    const Head = useSite() === 2 ? LampHead : HorizonHead;
    return <Head verdict={verdict} scale={scale} object={verdict ? null : object} {...rest} />;
}
