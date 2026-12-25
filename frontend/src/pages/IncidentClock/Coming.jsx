import { COMING } from "../../utils/incidentRules";

/** Laws that are announced. They start no clock here. */
export default function Coming() {
    return (
        <section>
            <h2>Coming, not in force yet</h2>
            <ul className="inc-coming">
                {COMING.map(([place, words, state, url]) => <li key={state}><b>{place}</b><span>{words}</span><a href={url} target="_blank" rel="noreferrer">{state}</a></li>)}
            </ul>
        </section>
    );
}
