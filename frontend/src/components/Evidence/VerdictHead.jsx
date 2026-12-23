// The head of a page. A verdict lights a lamp and one of the three slots in a steel
// bar. Before that, the page's object stands in their place.

import { useContext } from "react";
import Object3D from "../Object3D";
import { PageObject } from "../Object3D/page";
import { VERDICT } from "./verdicts";
import "./evidence.css";

const PLACES = ["SAFE", "SUSPICIOUS", "DANGEROUS"];

export default function VerdictHead({ verdict = null, scale = true, title, children }) {
    const own = useContext(PageObject);
    const object = verdict ? null : own;
    const v = VERDICT[verdict];
    return (
        <section className="s2-head" data-object={object ? "" : undefined} data-lit={v?.stop ? "" : undefined} style={v && { "--tone": v.tone }}>
            {object && <div className="s2-object"><Object3D key={object} name={object} eager /></div>}
            {v && (
                <div key={verdict} className="s2-lamp" aria-hidden="true">
                    <svg viewBox="-16 -16 32 32"><path d={v.d} /></svg>
                </div>
            )}
            <div className="ns-head-words" aria-live="polite">
                <h1>{title}</h1>
                {children}
            </div>
            {scale && !object && (
                <div className="s2-slots" role="img" aria-label={v?.stop ? `Verdict scale: ${v.word}` : "Verdict scale: safe, suspicious, dangerous. No verdict yet."}>
                    {PLACES.map((place) => {
                        const on = v?.stop === place;
                        return <span key={place} data-on={on}>{on ? v.word : VERDICT[place].word}</span>;
                    })}
                </div>
            )}
        </section>
    );
}
