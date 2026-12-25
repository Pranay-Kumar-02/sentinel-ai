// Incident Clock: who has to be told about an incident, by when and with what.
// The incident stays in this browser; nothing on this page is sent anywhere.

import { useCallback, useEffect, useMemo, useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import ReportSheet from "../../components/Export/ReportSheet";
import { STORAGE_KEYS, useLocalStorage } from "../../hooks/useLocalStorage";
import { scrollPage } from "../../motion/scroll";
import { useHandoff } from "../../utils/handoff";
import { EMPTY, dueText, dutiesOf, incidentReport, openSteps, readIncident, toCalendar, tooOld, zone } from "../../utils/incidentClock";
import { CHECKED } from "../../utils/incidentRules";
import Coming from "./Coming";
import Countdown from "./Countdown";
import Duty from "./Duty";
import IncidentForm from "./IncidentForm";
import Preview from "./Preview";
import Rail from "./Rail";
import "../Workspace/tools.css";
import "./incident.css";

/** The time, once a second. */
function useNow() {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);
    return now;
}

function headline(next, duties, now) {
    if (next) return next.at < now ? `The report to ${next.duty.to} is late` : `Tell ${next.duty.to} next`;
    return duties.some((d) => d.steps.some((s) => s.waits)) ? "Nothing is due until the next step starts" : "Every report with a date is sent";
}

function saveCalendar(duties) {
    const url = URL.createObjectURL(new Blob([toCalendar(duties)], { type: "text/calendar" }));
    Object.assign(document.createElement("a"), { href: url, download: "incident-deadlines.ics" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Remove({ onRemove }) {
    const [sure, setSure] = useState(false);
    return (
        <section>
            <h2>Keep or delete</h2>
            <p className="ns-quiet look-hint">This incident lives only in this browser. Clearing your browsing data also clears it, so save the PDF.</p>
            <div className="look-again" role="group" aria-label="Delete incident">
                {sure ? (
                    <>
                        <button type="button" className="ns-btn" onClick={onRemove}>Delete the incident</button>
                        <button type="button" className="ns-btn" data-quiet="" onClick={() => setSure(false)}>Keep it</button>
                    </>
                ) : <button type="button" className="ns-link" onClick={() => setSure(true)}>Delete this incident</button>}
            </div>
        </section>
    );
}

function Plan({ incident, duties, now, onChange, onEdit, onRemove }) {
    const [print, setPrint] = useState(null);
    const printed = useCallback(() => setPrint(null), []);
    const open = openSteps(duties), next = open[0];
    const late = next && next.at < now;
    return (
        <>
            <VerdictHead scale={false} title={headline(next, duties, now)}>
                {next && (
                    <>
                        <Countdown ms={next.at - now} />
                        <p>{late ? "Late since" : "Due"} {dueText(next.step)}. {next.step.name}, {next.step.basis}.{late && " Send it now and say why it is late."}</p>
                    </>
                )}
                {!next && <p>Times that start later appear below as soon as you enter the moment that starts them.</p>}
                <div className="look-again">
                    {open.some((s) => s.at > now) && <button type="button" className="ns-btn" onClick={() => saveCalendar(duties)}>Save to my calendar</button>}
                    <button type="button" className="ns-btn" data-quiet="" onClick={() => setPrint(incidentReport(incident, duties))}>Save as PDF</button>
                    <button type="button" className="ns-btn" data-quiet="" onClick={onEdit}>Change the answers</button>
                </div>
            </VerdictHead>
            <div className="ns-work">
                <Rail duties={duties} aware={Date.parse(incident.aware)} now={now} />
                <section>
                    <h2>{duties.length === 1 ? "One law fits your answers" : `${duties.length} laws fit your answers`}</h2>
                    <p className="ns-quiet look-hint">Whether a law really applies depends on the test beside it. Ask a lawyer when you are unsure, but do not let the first deadline pass while you wait.</p>
                    <div className="inc-duties">
                        {duties.map((d) => <Duty key={d.id} duty={d} incident={incident} now={now} onChange={onChange} />)}
                    </div>
                </section>
                <Coming />
                <Remove onRemove={onRemove} />
            </div>
            {print && <ReportSheet report={print} onDone={printed} />}
        </>
    );
}

export default function IncidentClock() {
    const [raw, setRaw, forget] = useLocalStorage(STORAGE_KEYS.INCIDENT, null);
    const incident = useMemo(() => readIncident(raw), [raw]);
    const [editing, setEditing] = useState(false);
    const now = useNow();
    const duties = dutiesOf(incident, now);
    const change = useCallback((patch) => setRaw((old) => { const i = readIncident(old); return { ...i, ...(typeof patch === "function" ? patch(i) : patch) }; }), [setRaw]);
    useHandoff("/incident", (evidence) => change({ evidence }));
    const show = (edit) => { setEditing(edit); scrollPage(0, { instant: true }); };

    if (incident.started && duties.length > 0 && !editing) {
        return (
            <Plan
                incident={incident} duties={duties} now={now} onChange={change} onEdit={() => show(true)}
                onRemove={() => { forget(); show(false); }}
            />
        );
    }
    return (
        <>
            <VerdictHead scale={false} title="Know who to tell, and by when">
                <p>After a break-in or a data leak, some laws give you only hours to report it. Answer four questions and see every deadline, counted down.</p>
            </VerdictHead>
            <div className="ns-work">
                {tooOld() && <div className="look-partial"><b>The laws on this page were last checked on {CHECKED}</b><p>Open the source of each rule before you rely on a date.</p></div>}
                <div className="ns-two">
                    <div className="inc-ask-side">
                        <IncidentForm incident={incident} duties={duties} now={now} onChange={change} onDone={() => { change({ started: true }); show(false); }} onClear={() => setRaw(EMPTY)} />
                        <Preview duties={duties} now={now} />
                    </div>
                    <section>
                        <h2>What it does</h2>
                        <ul className="tool-list">
                            <li><b>Counts down</b><span>Each deadline in your own time zone ({zone()}), the most urgent first.</span></li>
                            <li><b>Drafts the report</b><span>With what the law asks for. What nobody knows yet stays an open gap.</span></li>
                            <li><b>Reminds you</b><span>A calendar file with alarms, for when this page is closed.</span></li>
                            <li><b>Shows its sources</b><span>Every rule links to its law, last checked on {CHECKED}. It is not legal advice.</span></li>
                        </ul>
                    </section>
                </div>
                <Coming />
            </div>
        </>
    );
}
