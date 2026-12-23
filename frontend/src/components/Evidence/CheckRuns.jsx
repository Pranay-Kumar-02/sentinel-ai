// Which checks ran. A filled dot ran; a hatched dot did not, and says why.

import "./evidence.css";

/** rows: [{ name, words, ran }] */
export default function CheckRuns({ title, rows }) {
    return (
        <section>
            <h2>{title}</h2>
            <ul className="ns-run">
                {rows.map((r) => (
                    <li key={r.name} data-ran={r.ran}><span>{r.name}</span><span>{r.words}</span></li>
                ))}
            </ul>
        </section>
    );
}
