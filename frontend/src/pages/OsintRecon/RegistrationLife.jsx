// The time a domain has been registered, drawn to scale: from its first day to
// the day it is paid until, with today marked.

import { dayText } from "../../utils/domainReport";

const pc = (n) => `${(n * 100).toFixed(3)}%`;

export default function RegistrationLife({ life, registrar }) {
    const end = life.expires === null ? null : `${life.expired ? "Expired" : "Paid until"} ${dayText(life.expires)}`;
    const solid = Math.min(life.today, life.paid ?? 1);
    return (
        <section className="ns-lit dom-life" data-life={life.tone}>
            <div className="ns-cap"><h2>Registration life, drawn to time</h2><span>{registrar}</span></div>
            <div className="dom-line">
                <p className="dom-ends"><b>Registered {dayText(life.created)}</b><span>{end}</span></p>
                <div className="dom-bar" role="img" aria-label={`Registered for ${life.age}. ${end ?? "No end date given"}.`}>
                    <i className="dom-past" style={{ width: pc(solid) }} />
                    {!life.expired && life.paid !== null && <i className="dom-left" style={{ left: pc(life.today) }} />}
                    {life.ticks.map((t) => <span key={t.t} className="dom-tick" data-edge={t.at < 0.04 ? "start" : t.at > 0.96 ? "end" : undefined} style={{ left: pc(t.at) }}>{t.text}</span>)}
                    <i className="dom-today" style={{ left: pc(life.today) }} />
                </div>
                <p className="dom-now" style={{ "--at": pc(life.today) }}><span>Today, after {life.age}{life.updated ? `. Record updated ${dayText(life.updated)}` : ""}</span></p>
            </div>
        </section>
    );
}
