// What to do next, as a short checked list.

import "../Evidence/evidence.css";

export default function Steps({ title = "What to do now", items }) {
    return (
        <section>
            <h2>{title}</h2>
            <ul className="ns-steps">
                {items.map((x) => (
                    <li key={x}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7" /></svg>
                        <span>{x}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
