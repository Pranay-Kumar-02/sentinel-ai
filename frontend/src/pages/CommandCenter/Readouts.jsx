// The state of the outside world in one line, under the opening panel. A source that
// has not answered shows a dash and says so.

import PageLink from "../../components/Shell/PageLink";
import { minutesText } from "../../utils/watch";

function Readout({ value, label, note, to, alarm, onNavigate }) {
    return (
        <li data-alarm={alarm}>
            <PageLink to={to} onNavigate={onNavigate}>
                <b>{value ?? "–"}</b>
                <span>{label}<small>{note}</small></span>
            </PageLink>
        </li>
    );
}

export default function Readouts({ recent, hot, view, error, onNavigate }) {
    const known = recent.cves.length > 0;
    // Without CISA’s list nobody can say how many are used in attacks, so it is not zero.
    const told = known && (hot.length > 0 || Boolean(recent.feeds?.kev?.catalog_version));
    const waiting = recent.status === "loading" ? "Asking the databases" : "No answer right now";
    return (
        <ul className="d2-now" aria-label="Right now">
            <Readout to="/cve" onNavigate={onNavigate} alarm={hot.length > 0} value={told ? hot.length : null} label={hot.length === 1 ? "flaw used in attacks" : "flaws used in attacks"} note={told ? "Among the new ones, from CISA KEV" : known ? "CISA’s list did not answer" : waiting} />
            <Readout to="/cve" onNavigate={onNavigate} value={known ? recent.cves.length : null} label="new critical and high flaws" note={known ? "Listed from the last 7 days, from NVD" : waiting} />
            <Readout to="/intelligence" onNavigate={onNavigate} value={view.count > 0 ? view.count : null} label="malware links" note={view.count > 0 ? `Latest reports${view.minutes ? `, ${minutesText(view.minutes)}` : ""}, from URLhaus` : error ? "No answer right now" : "Asking URLhaus"} />
        </ul>
    );
}
