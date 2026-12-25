// Look-alike Domains: names close to yours that are in use, with the letters
// that differ marked.

import { useMemo, useState } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import VerdictHead from "../../components/Evidence/VerdictHead";
import ExportPanel from "../../components/Export/ExportPanel";
import LookupForm from "../../components/Lookup/LookupForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import PageLink from "../../components/Shell/PageLink";
import { useLookup } from "../../hooks/useLookup";
import { lookalikeCase } from "../../utils/caseReport";
import { handOff } from "../../utils/handoff";
import { copyToClipboard } from "../../utils/helpers";
import { groupLookalikes } from "../../utils/lookalikes";
import { markCheckUsed } from "../../utils/scoreEngine";
import "./recon.css";

const SERVER_LIMIT = 300; // routers/typosquat.py tries at most this many names
const LIVE_LIMIT = 20; // and opens at most this many of them
const RATING = { CRITICAL: "critical (more than 10)", HIGH: "high (6 to 10)", MEDIUM: "medium (1 to 5)", SAFE: "clean (none)" };
const STEPS = [
    "Register the closest names yourself, so nobody else can use them.",
    "Set up DMARC on your domain, so forged mail in your name fails the check.",
    "Report clearly harmful domains to their registrar.",
    "Tell your users which address is really yours, and not to trust close copies.",
    "Set an alert for your brand name, such as Google Alerts, to hear about imitations.",
];

function Name({ item, onOpen }) {
    return (
        <li data-live={item.live === true}>
            <button type="button" onClick={() => onOpen(item.domain)} aria-label={`Look up ${item.domain}`}>
                {item.parts.map((p, i) => (p.changed ? <mark key={i} data-gap={!p.text}>{p.text}</mark> : p.text))}
            </button>
            {item.live === true && <span>Opens a website{item.status_code ? ` (${item.status_code})` : ""}</span>}
            {item.live === false && <span>No website opened</span>}
        </li>
    );
}

const headTitle = (data) => (data.registered_count === 0 ? `No close copies of ${data.original_domain} found` : `${data.registered_count} ${data.registered_count === 1 ? "name" : "names"} close to ${data.original_domain} ${data.registered_count === 1 ? "is" : "are"} in use`);

function Result({ data, tested, onOpen, onNavigate }) {
    const [copied, setCopied] = useState(false);
    const groups = groupLookalikes(data);
    const report = useMemo(() => lookalikeCase(data, headTitle(data)), [data]);
    const open = data.registered.filter((r) => r.live === true).length;
    const tried = data.registered.filter((r) => r.live !== null).length;
    async function copy() {
        await copyToClipboard(data.registered.map((r) => r.domain).join("\n"));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }
    return (
        <div className="ns-work">
            {data.registered_count > 0 && (
                <section className="ns-lit twin-sheet">
                    <div className="ns-cap"><h2>What was changed, marked in each name</h2><span>Choose a name to look it up</span></div>
                    <div className="twin-groups">
                        {groups.map((g) => (
                            <section key={g.kind} data-many={g.items.length > 6}>
                                <h3>{g.title} <span>{g.items.length}</span></h3>
                                <ul>{g.items.map((x) => <Name key={x.domain} item={x} onOpen={onOpen} />)}</ul>
                            </section>
                        ))}
                    </div>
                </section>
            )}
            <div className="ns-two">
                {data.registered_count > 0 ? <Steps items={STEPS} /> : (
                    <section><h2>Nothing to act on</h2><p className="ns-quiet look-hint">Check again from time to time. New names are registered every day.</p></section>
                )}
                <CheckRuns title="How this was checked" rows={[
                    { name: "Close names tried", ran: true, words: String(data.total_permutations) },
                    { name: "Answered in DNS", ran: true, words: String(data.registered_count) },
                    { name: "Opened to see if there is a website", ran: tested && tried > 0, words: tested ? `${open} of ${tried} did` : "Not asked for" },
                    { name: "Who owns each name", ran: false, words: "Not checked here" },
                ]} />
            </div>
            <section>
                <h2>Read this before you act</h2>
                <ul className="look-notes">
                    <li>Some of these may be yours or belong to unrelated businesses. This check does not look at owners. <PageLink to="/ctwatch" onNavigate={onNavigate} className="ns-link">Certificate Watch</PageLink> does.</li>
                    <li>A name counts as in use when DNS returns an address for it. A registered name without an address is missed.</li>
                    <li>The server rates the count alone: {RATING[data.risk_level] ?? data.risk_level}.</li>
                    {data.total_permutations >= SERVER_LIMIT && <li>The server stops at {SERVER_LIMIT} names. Yours has more close names than that, so some were not tried.</li>}
                    {tested && data.registered_count > LIVE_LIMIT && <li>Only the first {LIVE_LIMIT} names were opened. The others show no website result.</li>}
                </ul>
                {data.registered_count > 0 && <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={copy}>{copied ? "Copied" : "Copy all names"}</button></div>}
            </section>
            {data.registered_count > 0 && <ExportPanel report={report} raw={data} kind="look-alikes" />}
        </div>
    );
}

export default function TyposquatWatchdog({ onNavigate }) {
    const { data, error, loading, startedAt, run, reset } = useLookup();
    const [domain, setDomain] = useState("");
    const [live, setLive] = useState(false);

    async function check(value) {
        window.scrollTo({ top: 0, behavior: "instant" });
        if (await run(`/typosquat/check?domain=${encodeURIComponent(value.toLowerCase())}&check_live=${live}`)) markCheckUsed("typosquat");
    }
    const open = (name) => { handOff("/osint", name); onNavigate?.("/osint"); };

    if (data) {
        const n = data.registered_count;
        return (
            <>
                <VerdictHead scale={false} title={headTitle(data)}>
                    <p>{data.total_permutations} close names were tried. {n > 0 ? "In use does not mean harmful: some may be your own." : "None of them returned an address."}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setDomain(""); }}>Check another domain</button></div>
                </VerdictHead>
                <Result data={data} tested={live} onOpen={open} onNavigate={onNavigate} />
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title={`Trying names close to ${domain}`} />
                <div className="ns-work"><Waiting since={startedAt} onCancel={reset}>Up to {SERVER_LIMIT} names are looked up in DNS{live ? ", then opened one by one" : ""}.</Waiting></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead scale={false} title="Find names that pass for yours">
                <p>Scammers register names one letter away from the real one. See which of those are in use.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <LookupForm label="Your domain" value={domain} onChange={setDomain} onSubmit={check} placeholder="example.com" button="Find look-alikes" error={error}>
                        <label className="look-option"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />Also see if they open a website (slower)</label>
                    </LookupForm>
                    <section>
                        <h2>What is tried</h2>
                        <ul className="twin-kinds">
                            {[["Letters replaced, swapped, doubled or missing", "examp1e.com"], ["A hyphen or a word added", "example-login.com"], ["Another ending", "example.co"]].map(([what, eg]) => <li key={what}><span>{what}</span><span>{eg}</span></li>)}
                        </ul>
                        <p className="ns-quiet look-hint">No key or account is needed. With the option on, Sentinel’s server opens each site’s first page; nothing is opened on your device.</p>
                    </section>
                </div>
            </div>
        </>
    );
}
