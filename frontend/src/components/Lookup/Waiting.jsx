// Says how long the server has had the question. No made-up progress.

import { useEffect, useState } from "react";
import "./lookup.css";

export default function Waiting({ since, onCancel, children }) {
    const [now, setNow] = useState(since);
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(t);
    }, []);
    return (
        <section className="look-wait">
            <h2>Waiting for the server</h2>
            <p>Sent {Math.max(0, Math.round((now - since) / 1000))} s ago. {children} A server that was asleep needs about a minute more.</p>
            <button type="button" className="ns-btn" data-quiet="" onClick={onCancel}>Cancel</button>
        </section>
    );
}
