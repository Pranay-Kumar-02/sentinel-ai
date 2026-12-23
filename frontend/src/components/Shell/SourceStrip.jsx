// Which sources are working, and how fresh they are. Filled dot: answered.
// Hatched dot: not set up, failed, or not asked yet; the words say which.

import { useSyncExternalStore } from "react";
import { useBackendHealth } from "../../hooks/useBackendHealth";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { getSources, sourceRows, subscribeSources } from "../../utils/sources";

export default function SourceStrip() {
    const { alive } = useBackendHealth();
    const { feed, error } = useThreatFeed({ maxItems: 1, intervalMs: 60_000 });
    const sources = useSyncExternalStore(subscribeSources, getSources);
    return (
        <footer className="ns-sources" aria-label="Sources">
            <ul tabIndex={0}>
                {sourceRows({ alive, feed, feedError: error, sources }).map(([name, words, on]) => (
                    <li key={name}><i className="ns-dot" data-on={on} aria-hidden="true" /><b>{name}</b> {words}</li>
                ))}
            </ul>
        </footer>
    );
}
