// One law: who receives the report, when it applies, and each report it asks for.

import { useId, useState } from "react";
import { copyText } from "../../utils/clipboard";
import { cap, draftText, dueText, span, toField } from "../../utils/incidentClock";
import { MOMENTS } from "../../utils/incidentRules";

function Draft({ incident, duty, step }) {
    const [text, setText] = useState(() => draftText(incident, duty, step));
    const [said, setSaid] = useState("");
    return (
        <div className="inc-draft">
            <label>Draft. Fill in every gap in brackets.<textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(24, text.split("\n").length + 1)} spellCheck="false" /></label>
            <p>
                <button type="button" className="ns-btn" onClick={async () => setSaid(await copyText(text) ? "Draft copied." : "Your browser blocked copying.")}>Copy the draft</button>
                <span role="status">{said || "Changes here are not kept. Copy the text before you leave."}</span>
            </p>
        </div>
    );
}

function Step({ duty, step, incident, now, onChange }) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const { sent, at, key, needs } = step;
    const late = at && !sent && at < now;
    const stamp = (field, k) => (value) => onChange((i) => {
        const next = { ...i[field] };
        if (value) next[k] = new Date(value).toISOString(); else delete next[k];
        return { [field]: next };
    });
    const state = sent ? "sent" : late ? "late" : at ? "open" : "waits";
    return (
        <li data-state={state}>
            <i aria-hidden="true" />
            <div className="inc-step">
                <h4>{step.name}</h4>
                <p>{at ? <><b>{dueText(step)}</b><br />{cap(step.basis)}</> : cap(step.basis)}{step.note && !sent && `. ${step.note}`}</p>
            </div>
            <p className="inc-left">
                {sent ? !at ? "Done" : sent <= at ? `Sent ${span(at - sent)} early` : `Sent ${span(sent - at)} late`
                    : late ? `${span(at - now)} late` : at ? <>{span(at - now)} <small>left</small></> : step.waits ? <small>Not started</small> : <small>No fixed date</small>}
            </p>
            <div className="inc-do">
                {needs && !sent && <label htmlFor={`${id}-m`}>{MOMENTS[needs]}<input id={`${id}-m`} type="datetime-local" value={toField(incident.moments[needs])} onChange={(e) => stamp("moments", needs)(e.target.value)} /></label>}
                {sent ? (
                    <>
                        <label htmlFor={`${id}-s`}>Sent on<input id={`${id}-s`} type="datetime-local" value={toField(sent)} onChange={(e) => e.target.value && stamp("sent", key)(e.target.value)} /></label>
                        <button type="button" className="ns-link" onClick={() => stamp("sent", key)(null)}>Not sent yet</button>
                    </>
                ) : <button type="button" className="ns-btn" data-quiet="" onClick={() => stamp("sent", key)(Date.now())}>{step.id === "people" ? "Mark as done" : "Mark as sent"}</button>}
                <button type="button" className="ns-link" aria-expanded={open} aria-controls={`${id}-d`} onClick={() => setOpen(!open)}>{open ? "Close the draft" : "Write the draft"}</button>
            </div>
            <div id={`${id}-d`} className="inc-paper" hidden={!open}>{open && <Draft incident={incident} duty={duty} step={step} />}</div>
        </li>
    );
}

export default function Duty({ duty: d, incident, now, onChange }) {
    return (
        <article className="ns-lit inc-duty">
            <header>
                <h3>{cap(d.to.replace(/^(the|your) /, ""))}</h3>
                <p>{d.place}</p>
                <dl>
                    <div><dt>It applies when</dt><dd>{d.only}</dd></div>
                    <div><dt>How to report</dt><dd>{d.how} {d.link && <a href={d.link[1]} target="_blank" rel="noreferrer">{d.link[0]}</a>}</dd></div>
                    <div><dt>The law</dt><dd><a href={d.url} target="_blank" rel="noreferrer">{d.law}</a></dd></div>
                </dl>
            </header>
            <ol className="inc-steps">{d.steps.map((s) => <Step key={s.id} duty={d} step={s} incident={incident} now={now} onChange={onChange} />)}</ol>
        </article>
    );
}
