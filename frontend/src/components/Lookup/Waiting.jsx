// Says how long an answer has been awaited. No made-up progress.

import { useEffect, useState } from "react";
import "./lookup.css";

/** `local`: the work happens in this browser, not on the server. */
export default function Waiting({ since, onCancel, local = false, children }) {
    const [now, setNow] = useState(since);
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    const seconds = Math.max(0, Math.round((now - since) / 1000));
    return (
        <section className="look-wait">
            <h2>{local ? "Working in this tab" : "Waiting for the server"}</h2>
            <p>{local ? `Started ${seconds} s ago. ` : `Sent ${seconds} s ago. `}{children}{!local && " A server that was asleep needs about a minute more."}</p>
            <button type="button" className="ns-btn" data-quiet="" onClick={onCancel}>Cancel</button>
        </section>
    );
}
