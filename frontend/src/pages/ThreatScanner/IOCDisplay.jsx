// Links, email addresses and phone numbers read out of what was checked.

import { useState } from "react";
import { copyToClipboard, extractEmails, extractPhones, extractUrls } from "../../utils/helpers";
import { reportView } from "../../utils/reportView";

function Copy({ value }) {
    const [copied, setCopied] = useState(false);
    async function copy() {
        await copyToClipboard(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    }
    return <button type="button" className="ns-link" aria-label={`Copy ${value}`} onClick={copy}>{copied ? "Copied" : "Copy"}</button>;
}

export default function IOCDisplay({ result }) {
    const view = reportView(result);
    const raw = typeof result?.input === "string" ? result.input : "";
    const rows = [
        ["Link", view.urls.length ? view.urls : extractUrls(raw)],
        ["Email", view.emails.length ? view.emails : extractEmails(raw)],
        ["Phone", view.phones.length ? view.phones : extractPhones(raw)],
    ].flatMap(([type, items]) => items.map((item) => [type, typeof item === "string" ? item : item.value ?? String(item)]));

    if (rows.length === 0) return <p className="ns-quiet">No links, addresses or phone numbers in it.</p>;
    return (
        <ul className="scan-found">
            {rows.map(([type, value], i) => <li key={i}><span className="ns-quiet">{type}</span><span>{value}</span><Copy value={value} /></li>)}
        </ul>
    );
}
