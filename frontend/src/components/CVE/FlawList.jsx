// Vulnerabilities in groups: what to do now, soon, and what to keep an eye on.

import { useEffect, useState } from "react";
import { TIER_ORDER, tierStyle } from "../../utils/cvePriority";
import { ASKED } from "../../utils/showFlaw";
import Flaw from "./Flaw";
import { TierBadge } from "./PriorityBlock";
import "./cve.css";

const FIRST = 12;

function Group({ tier, list, startOpen, Record }) {
    const [all, setAll] = useState(false);
    useEffect(() => {
        const unfold = (e) => { if (list.some((c) => (c.key ?? c.id) === e.detail)) setAll(true); };
        window.addEventListener(ASKED, unfold);
        return () => window.removeEventListener(ASKED, unfold);
    }, [list]);
    const shown = all || list.length <= FIRST + 2 ? list : list.slice(0, FIRST);
    return (
        <section className="flaw-group">
            <h3><TierBadge tier={tier} /> <span>{list.length}</span></h3>
            <p className="ns-quiet">{tier === "act" && list.some((c) => c.malware) ? "Reported as malware on OSV.dev, or used in attacks by CISA’s records. Remove malware, and patch or isolate the rest today." : tierStyle(tier).why}</p>
            <ul>{shown.map((c) => <Flaw key={c.key ?? c.id} cve={c} startOpen={startOpen} Record={Record} />)}</ul>
            {shown.length < list.length && <button type="button" className="ns-btn flaw-all" data-quiet="" onClick={() => setAll(true)}>Show all {list.length}</button>}
        </section>
    );
}

export default function FlawList({ cves, openOnly = false, Record }) {
    const groups = TIER_ORDER.map((tier) => ({ tier, list: cves.filter((c) => (c.priority?.tier ?? "track") === tier) })).filter((g) => g.list.length);
    return groups.map(({ tier, list }) => <Group key={tier} tier={tier} list={list} startOpen={openOnly && cves.length === 1} Record={Record} />);
}
