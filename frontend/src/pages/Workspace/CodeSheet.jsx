// The lines a finding is about, with a line of context on each side. Marks
// carry the finding's number, so the page can join them to the finding.

import { Fragment } from "react";
import { excerpts } from "../../utils/workflowAudit";

export default function CodeSheet({ files, findings }) {
    const sheets = excerpts(files, findings);
    const long = sheets.reduce((n, s) => n + s.rows.length, 0) > 26;
    return (
        <div className="ns-msg ns-code" data-long={long} tabIndex={long ? 0 : undefined}>
            {sheets.map((s) => (
                <Fragment key={s.name}>
                    <h2>{s.name}</h2>
                    <ol>
                        {s.rows.map((r) => (r.gap ? <li key={r.line} data-gap=""><span aria-label="Lines left out">…</span></li> : (
                            <li key={r.line}>
                                <span>{r.line}</span>
                                <code>{r.hits ? <>{r.text.match(/^\s*/)[0]}<mark data-tone={r.severity} data-ends={r.hits.join(" ")}>{r.text.trim()}{r.hits.map((n) => <sup key={n}>{n}</sup>)}</mark></> : r.text}</code>
                            </li>
                        )))}
                    </ol>
                </Fragment>
            ))}
        </div>
    );
}
