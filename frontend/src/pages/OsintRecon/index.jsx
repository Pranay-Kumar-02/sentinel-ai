// OSINT Recon: what public records say about a domain, link or IP address.

import { useEffect, useState, useSyncExternalStore } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import RecentScans from "../../components/Evidence/RecentScans";
import VerdictHead from "../../components/Evidence/VerdictHead";
import LookupForm from "../../components/Lookup/LookupForm";
import Waiting from "../../components/Lookup/Waiting";
import { SCAN_TYPES, useAnalysis } from "../../hooks/useAnalysis";
import { domainHeadline } from "../../utils/domainReport";
import { useHandoff } from "../../utils/handoff";
import { getSources, plannedLinkChecks, subscribeSources } from "../../utils/sources";
import DomainReport from "./DomainReport";
import "./osint.css";

const TRY = ["wikipedia.org", "paypa1-secure.net", "hdfc-alert.xyz", "amazon-prize.tk"];

export default function OsintRecon({ onNavigate, onVerdict }) {
    const { analyze, result, state, error, input, startedAt, cancelScan, reset } = useAnalysis(SCAN_TYPES.DOMAIN);
    const { engines } = useSyncExternalStore(subscribeSources, getSources);
    const [query, setQuery] = useState("");

    function check(value) {
        setQuery(value);
        window.scrollTo({ top: 0, behavior: "instant" });
        analyze(value, SCAN_TYPES.DOMAIN);
    }
    useHandoff("/osint", check);

    const head = state === "success" && result ? domainHeadline(result) : null;
    const verdict = head?.verdict;
    useEffect(() => { if (verdict) onVerdict?.(verdict); }, [verdict, onVerdict]);

    if (head) {
        return (
            <>
                <VerdictHead verdict={verdict} title={head.title}>
                    <p>{head.why}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setQuery(""); }}>Look up another</button></div>
                </VerdictHead>
                <DomainReport result={result} />
            </>
        );
    }
    if (state === "loading") {
        return (
            <>
                <VerdictHead title={`Looking up ${input}`} />
                <div className="ns-work"><Waiting since={startedAt} onCancel={cancelScan}>Registries and hosting records answer at their own speed.</Waiting></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead title="See who is behind a domain">
                <p>Its age, its owner’s records, where it runs and whether it copies a known brand.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <LookupForm label="Domain, link or IP address" value={query} onChange={setQuery} onSubmit={check} placeholder="example.com" button="Look it up" error={error} hint="Sentinel reads public records. It does not open the site itself." />
                    <CheckRuns title="What will run" rows={plannedLinkChecks(engines)} />
                </div>
                <div className="ns-two">
                    <section>
                        <h2>Try one</h2>
                        <ul className="look-tries">{TRY.map((x) => <li key={x}><button type="button" className="ns-link" onClick={() => setQuery(x)}>{x}</button></li>)}</ul>
                        <p className="ns-quiet">The last three are written the way scam names are. Each is looked up for real.</p>
                    </section>
                    <section>
                        <h2>Last checked in this browser</h2>
                        <RecentScans limit={4} onNavigate={onNavigate} />
                    </section>
                </div>
            </div>
        </>
    );
}
