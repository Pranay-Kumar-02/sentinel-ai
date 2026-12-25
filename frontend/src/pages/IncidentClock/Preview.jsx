import { cap, dueText, openSteps, span } from "../../utils/incidentClock";

/** Beside the questions: what the answers lead to so far. */
export default function Preview({ duties, now }) {
    const open = openSteps(duties), waiting = duties.flatMap((d) => d.steps).filter((s) => s.waits).length;
    if (!duties.length) return null;
    return (
        <aside className="inc-preview" aria-label="Deadlines so far">
            <div>
                <h2>Your deadlines so far</h2>
                <ol>
                    {open.slice(0, 5).map(({ duty, step, at }) => (
                        <li key={step.key} data-late={at < now || undefined}>
                            <b>{at < now ? `${span(at - now)} late` : span(at - now)}</b>
                            <span>{cap(duty.short ?? duty.to)}<small>{step.name}, {dueText(step)}</small></span>
                        </li>
                    ))}
                </ol>
                {(open.length > 5 || waiting > 0) && <p>{[open.length > 5 && `${open.length - 5} more with a date`, waiting > 0 && `${waiting} that ${waiting === 1 ? "starts" : "start"} later`].filter(Boolean).join(", ")}.</p>}
            </div>
        </aside>
    );
}
