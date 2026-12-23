// Why a flaw got its priority: each reason with its source and date, then the
// KEV, EPSS and SSVC records behind it. Sits on the lit surface.

import { pctFloor, tierStyle } from "../../utils/cvePriority";
import "./cve.css";

export function TierBadge({ tier }) {
    return (
        <span className="tier" data-tier={tier}>
            <i aria-hidden="true" />{tierStyle(tier).label}
        </span>
    );
}

export default function PriorityBlock({ priority }) {
    if (!priority) return null;
    const { kev, epss, ssvc } = priority;
    return (
        <section aria-label="Priority">
            <h4>Why it is marked “{tierStyle(priority.tier).label}”</h4>
            <ul className="flaw-why">
                {priority.reasons.map((r) => <li key={r.text}>{r.text}{r.source && <span> {r.source}{r.date ? `, ${r.date}` : ""}</span>}</li>)}
            </ul>
            <dl className="flaw-facts">
                {kev && <div><dt>On CISA’s exploited list</dt><dd>Added {kev.date_added}{kev.due_date ? `. US agencies had to fix it by ${kev.due_date}` : ""}</dd></div>}
                {kev?.ransomware === "Known" && <div><dt>Ransomware</dt><dd>Used in known campaigns</dd></div>}
                <div><dt>Chance of attack in 30 days (EPSS)</dt><dd>{epss ? `${pctFloor(epss.score)}, higher than ${pctFloor(epss.percentile)} of all flaws. Model of ${epss.date}` : "Not scored"}</dd></div>
                {ssvc && <div><dt>CISA’s assessment{ssvc.assessed_at ? `, ${ssvc.assessed_at}` : ""}</dt><dd>Exploitation: {ssvc.exploitation ?? "not stated"}. Can be automated: {ssvc.automatable ?? "not stated"}. Impact: {ssvc.technical_impact ?? "not stated"}</dd></div>}
            </dl>
            {kev?.required_action && <p className="flaw-do"><b>What CISA requires.</b> {kev.required_action}</p>}
        </section>
    );
}
