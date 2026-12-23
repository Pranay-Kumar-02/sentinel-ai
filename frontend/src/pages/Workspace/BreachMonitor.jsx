// Breach Monitor: which known breaches list an email address, when they
// happened and what leaked in each.

import { useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import LookupForm from "../../components/Lookup/LookupForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { useLookup } from "../../hooks/useLookup";
import { breachMarks, breachTime, breachYears, groupBreaches, hasPasswords, isSecret, leakedTypes, levelOf } from "../../utils/breaches";
import { dayText } from "../../utils/domainReport";
import { htmlToText } from "../../utils/text";
import "./recon.css";

const FIRST = 10;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function steps(breaches) {
    const leaked = breaches.some(hasPasswords);
    return [
        leaked ? "Change the password on each site listed with a leaked password, and anywhere you used the same one." : "No password is listed in these breaches. Change any you use on more than one site anyway.",
        "Turn on two-step sign-in, first for your email account.",
        "Use a password manager, so that every site gets its own password.",
        "Expect messages that quote your real details. Go to the site yourself instead of using a link.",
        "Watch the accounts linked to this address for sign-ins or payments you did not make.",
    ];
}

function Years({ years, undated }) {
    const most = Math.max(...years.map((y) => y.items.length));
    const every = Math.max(1, Math.ceil(years.length / 7));
    const secrets = years.reduce((n, y) => n + y.items.filter((b) => levelOf(b) === "secrets").length, 0);
    return (
        <section className="ns-lit leak-sheet">
            <div className="ns-cap"><h2>When they happened, one square for each breach</h2><span>{undated > 0 && `${undated} without a date`}</span></div>
            <div className="leak-years" style={{ "--n": years.length, "--most": most }} role="img" aria-label={years.filter((y) => y.items.length).map((y) => `${y.year}: ${y.items.length}`).join(", ")}>
                {years.map((y, i) => (
                    <div key={y.year}>
                        <div className="leak-stack">{y.items.map((b) => <i key={b.Name} data-level={levelOf(b)} title={`${b.Title}, ${b.BreachDate}`} />)}</div>
                        <span data-shown={i % every === 0}>{y.year}</span>
                    </div>
                ))}
            </div>
            <p className="leak-key"><span><i data-level="secrets" /> Passwords, payment or ID details leaked ({secrets})</span><span><i /> Other details</span></p>
        </section>
    );
}

function Breach({ b }) {
    const t = breachTime(b);
    const marks = breachMarks(b);
    const text = htmlToText(b.Description);
    return (
        <li>
            <div>
                <h4>{b.Title ?? b.Name}</h4>
                <p>{t === null ? "Date unknown" : dayText(t)}. {b.PwnCount ? `${plural(b.PwnCount, "account")}.` : "Size unknown."}</p>
                {marks.length > 0 && <p className="leak-marks">{marks.join(", ")}</p>}
            </div>
            <div>
                <p className="leak-types">{(b.DataClasses ?? []).map((d, i) => <span key={d}>{i > 0 && ", "}{isSecret(d) ? <b>{d}</b> : d}</span>)}</p>
                {text && <details><summary>What happened</summary><p>{text}</p>{b.Domain && <p>Site: {b.Domain}</p>}</details>}
            </div>
        </li>
    );
}

function Group({ group }) {
    const [all, setAll] = useState(false);
    const shown = all ? group.items : group.items.slice(0, FIRST);
    return (
        <section className="leak-group" data-level={group.level}>
            <h3>{group.title} <span>{plural(group.items.length, "breach", "breaches")}. {group.note}.</span></h3>
            <ul>{shown.map((b) => <Breach key={b.Name} b={b} />)}</ul>
            {shown.length < group.items.length && <button type="button" className="ns-btn" data-quiet="" onClick={() => setAll(true)}>Show all {group.items.length}</button>}
        </section>
    );
}

function Result({ breaches }) {
    const { years, undated } = breachYears(breaches);
    const types = leakedTypes(breaches);
    const doubtful = breaches.filter((b) => b.IsVerified === false || b.IsFabricated || b.IsSpamList).length;
    return (
        <div className="ns-work">
            {years.length > 0 && <Years years={years} undated={undated} />}
            <div className="ns-two">
                <Steps items={steps(breaches)} />
                <section>
                    <h2>What these breaches contain</h2>
                    <ol className="leak-kinds">{types.slice(0, 8).map(([type, n]) => <li key={type}><span>{type}</span><i style={{ width: `${(n / breaches.length) * 100}%` }} data-secret={isSecret(type)} /><span>{n}</span></li>)}</ol>
                    <p className="ns-quiet look-hint">{types.length > 8 ? `And ${types.length - 8} more kinds. ` : ""}This is what each breach holds overall. It may not hold all of it about this address.</p>
                </section>
            </div>
            <section>
                <h2>Every breach</h2>
                {doubtful > 0 && <p className="ns-quiet look-hint">{plural(doubtful, "record is", "records are")} marked by the source as unverified, a spam list or likely made up. Give those less weight.</p>}
                {groupBreaches(breaches).map((g) => <Group key={g.level} group={g} />)}
            </section>
        </div>
    );
}

const PRIVACY = "The address goes to Sentinel’s server, which asks XposedOrNot. Breach details come from Have I Been Pwned, which is not sent the address. Sentinel does not save it, but it can appear in the server’s request log.";

export default function BreachMonitor() {
    const { data, error, loading, startedAt, run, reset } = useLookup();
    const [email, setEmail] = useState("");
    const [bad, setBad] = useState(null);

    function check(value) {
        if (!isEmail(value)) { setBad("That is not a full email address, such as name@example.com"); return; }
        setBad(null);
        window.scrollTo({ top: 0, behavior: "instant" });
        run(`/breach/check?email=${encodeURIComponent(value)}`);
    }

    if (data) {
        const breaches = data.breaches ?? [];
        const secrets = breaches.filter((b) => levelOf(b) === "secrets").length;
        const first = Math.min(...breaches.map((b) => breachTime(b) ?? Infinity));
        return (
            <>
                <VerdictHead scale={false} title={breaches.length === 0 ? "Not listed in any known breach" : `Listed in ${plural(breaches.length, "known breach", "known breaches")}`}>
                    <p className="leak-who">{data.email ?? email}</p>
                    <p>{breaches.length === 0
                        ? "XposedOrNot has no record of this address. Breaches that nobody has reported cannot be found."
                        : `${secrets === 0 ? "None of them" : secrets === breaches.length ? "All of them" : `${secrets} of them`} included passwords, payment or ID details.${Number.isFinite(first) ? ` The oldest is from ${new Date(first).getUTCFullYear()}.` : ""}`}</p>
                    <div className="look-again"><button type="button" className="ns-btn" data-quiet="" onClick={() => { reset(); setEmail(""); }}>Check another address</button></div>
                </VerdictHead>
                {breaches.length > 0 ? <Result breaches={breaches} /> : <div className="ns-work"><Steps title="Keep it that way" items={["Use a different password on every site. A password manager makes that easy.", "Turn on two-step sign-in, first for your email account.", "Check again from time to time. Breaches often come out months later."]} /></div>}
            </>
        );
    }
    if (loading) {
        return (
            <>
                <VerdictHead scale={false} title="Looking for this address in known breaches" />
                <div className="ns-work"><Waiting since={startedAt} onCancel={reset}>Details are fetched for each breach found.</Waiting></div>
            </>
        );
    }
    return (
        <>
            <VerdictHead scale={false} title="Find out if your email address leaked">
                <p>See which breaches list it, when they happened and what was taken.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <LookupForm label="Email address" type="email" value={email} onChange={(v) => { setEmail(v); setBad(null); }} onSubmit={check} placeholder="name@example.com" button="Check breaches" error={bad ?? error} />
                    <section>
                        <h2>Where the address goes</h2>
                        <p className="ns-quiet look-hint">{PRIVACY}</p>
                        <p className="ns-quiet look-hint">Check only addresses that are yours or that you are allowed to check.</p>
                    </section>
                </div>
            </div>
        </>
    );
}
