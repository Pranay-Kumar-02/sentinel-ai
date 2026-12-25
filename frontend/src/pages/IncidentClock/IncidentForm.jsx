// Four questions. The answers are kept as they are given.

import { useState } from "react";
import { evidenceLines, openSteps, span, toField } from "../../utils/incidentClock";
import { WHAT, WHERE, WHO } from "../../utils/incidentRules";

function Choices({ legend, options, value, onChange }) {
    return (
        <fieldset className="look-ask inc-ask">
            <legend>{legend}</legend>
            <div>
                {options.map(([id, label, hint]) => (
                    <label key={id}>
                        <input type="checkbox" checked={value.includes(id)} onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((x) => x !== id))} />
                        <span>{label}<small>{hint}</small></span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

/** What is still missing, or what the answers lead to. */
function outcome({ aware, who, what, where }, duties, now) {
    if (!aware) return { missing: "Enter when you noticed it." };
    if (Date.parse(aware) > now) return { missing: "The time you entered is in the future." };
    if (!what.length) return { missing: "Choose what happened." };
    if (what.includes("data") && !where.length && !who.length) return { missing: "Choose who you are, or where the people live." };
    if (!duties.length) return { missing: who.length || where.length ? "None of the laws on this page fits these answers. Contracts, insurers and other laws can still ask for a report." : "Choose who you are." };
    const next = openSteps(duties)[0], left = next && next.at - now;
    return { words: `${duties.length === 1 ? "One law fits" : `${duties.length} laws fit`} these answers.${next ? left > 0 ? ` The first report is due in ${span(left)}.` : " The first report is already late." : ""}` };
}

export default function IncidentForm({ incident, duties, now, onChange, onDone, onClear }) {
    const [asked, setAsked] = useState(false);
    const { missing, words } = outcome(incident, duties, Math.max(now, Date.parse(incident.aware) - 1000));
    const set = (key) => (value) => onChange({ [key]: value });
    const time = (value) => onChange({ aware: value ? new Date(value).toISOString() : null });
    const touched = incident.aware || incident.who.length || incident.what.length || incident.name || incident.evidence;
    return (
        <form className="ns-lit inc-form" onSubmit={(e) => { e.preventDefault(); if (missing) setAsked(true); else onDone(); }}>
            <div className="inc-when">
                <label htmlFor="inc-aware">When did you notice it, or when were you told?</label>
                <div>
                    <input id="inc-aware" type="datetime-local" value={toField(incident.aware)} onChange={(e) => time(e.target.value)} />
                    <button type="button" className="ns-btn" data-quiet="" onClick={() => onChange({ aware: new Date().toISOString() })}>Just now</button>
                </div>
            </div>
            <Choices legend="What happened?" options={WHAT} value={incident.what} onChange={set("what")} />
            <Choices legend="Who are you?" options={WHO} value={incident.who} onChange={set("who")} />
            {incident.what.includes("data") && <Choices legend="Where do the people live whose data it is?" options={WHERE} value={incident.where} onChange={set("where")} />}
            <div className="inc-names">
                <label>Name of the incident (optional)<input value={incident.name} maxLength={120} onChange={(e) => onChange({ name: e.target.value })} placeholder="Mail server break-in" autoComplete="off" /></label>
                <label>Who can be asked for more (optional)<input value={incident.contact} maxLength={160} onChange={(e) => onChange({ contact: e.target.value })} placeholder="Name, phone, email" autoComplete="off" /></label>
            </div>
            <div className="inc-evidence">
                {incident.evidence ? (
                    <>
                        <b>Evidence for the drafts</b>
                        {evidenceLines(incident.evidence).map((l) => <p key={l}>{l}</p>)}
                        <button type="button" className="ns-link" onClick={() => onChange({ evidence: null })}>Remove the evidence</button>
                    </>
                ) : <p>To fill the drafts with evidence, check the message, file or command first. Its result page has a button that brings you here.</p>}
            </div>
            <div className="look-go inc-go">
                <p role="status" data-missing={(missing && asked) || undefined}>{missing ? asked && missing : words}</p>
                {touched && <button type="button" className="ns-link" onClick={onClear}>Clear</button>}
                <button type="submit" className="ns-btn">Show the deadlines</button>
            </div>
        </form>
    );
}
