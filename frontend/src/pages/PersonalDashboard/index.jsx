// Personal Dashboard: a password check, this browser's settings, and your own checks.

import { useEffect, useId, useState } from "react";
import CheckRuns from "../../components/Evidence/CheckRuns";
import RecentScans from "../../components/Evidence/RecentScans";
import VerdictHead from "../../components/Evidence/VerdictHead";
import VerdictMark from "../../components/Evidence/VerdictMark";
import "../../components/Lookup/lookup.css";
import PageLink from "../../components/Shell/PageLink";
import { useTask } from "../../hooks/useLookup";
import { browserChecks, passkeyReady } from "../../utils/browserChecks";
import { timesLeaked } from "../../utils/password";
import { MIN_SCANS_FOR_SCORE, calculateScore, readScoreData } from "../../utils/scoreEngine";
import "../Workspace/score.css";
import "./dashboard.css";

function PasswordCheck() {
    const id = useId();
    const [value, setValue] = useState("");
    const [show, setShow] = useState(false);
    const { data, error, loading, run, reset } = useTask();
    const leaked = data?.count > 0;
    return (
        <div>
            <form className="ns-lit look-form pw-form" onSubmit={(e) => { e.preventDefault(); if (value) run(async (signal) => ({ count: await timesLeaked(value, signal) })); }}>
                <label className="ns-cap" htmlFor={id}>Has this password leaked?</label>
                <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => { setValue(e.target.value); reset(); }} placeholder="A password you use" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={`${id}-hint`} />
                <div className="look-go">
                    <button type="button" className="ns-link pw-show" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide it" : "Show it"}</button>
                    <button type="submit" className="ns-btn" disabled={!value || loading}>{loading ? "Checking" : "Check password"}</button>
                </div>
                <div role="status">
                    {data && (
                        <div className="pw-answer">
                            <h2><VerdictMark verdict={leaked ? "DANGEROUS" : "SAFE"} size={20} />{leaked ? `Seen ${data.count.toLocaleString("en-US")} ${data.count === 1 ? "time" : "times"} in leaks` : "Not in the known leaks"}</h2>
                            <p>{leaked ? "Attackers try leaked passwords first. Change it everywhere you use it, and never use it again." : "That does not make it strong. Use it for one account only, and turn on two-step sign-in."}</p>
                        </div>
                    )}
                    {error && <div className="pw-answer"><h2>The check did not finish</h2><p>{error}. Try again in a moment.</p></div>}
                </div>
            </form>
            <p id={`${id}-hint`} className="ns-quiet look-hint">Your password never leaves this browser. Only 5 of the 40 characters of its fingerprint are sent to Have I Been Pwned, which cannot tell which password you typed.</p>
        </div>
    );
}

export default function PersonalDashboard({ onNavigate }) {
    const [score] = useState(() => calculateScore(readScoreData()));
    const [rows] = useState(() => browserChecks());
    const [passkey, setPasskey] = useState(null);
    useEffect(() => {
        let on = true;
        passkeyReady().then((ok) => on && setPasskey(ok));
        return () => { on = false; };
    }, []);
    const browser = [...rows, { name: "Passkeys on this device", ran: Boolean(passkey), words: passkey === null ? "asking" : passkey ? "ready to use" : "not set up" }];
    const todo = score.factors.filter((f) => f.action);
    const { totalScans } = score.stats;
    return (
        <>
            <VerdictHead scale={false} title="A checkup for you and this browser">
                <p>Test a password against known leaks, see how this browser is set up, and look back at what you checked.</p>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <PasswordCheck />
                    <div>
                        <CheckRuns title="This browser" rows={browser} />
                        <p className="ns-quiet look-hint">A page cannot see whether your browser is up to date. Open its “About” page to check. A passkey signs you in without a password, so there is nothing to steal.</p>
                    </div>
                </div>
                <div className="ns-two">
                    <section>
                        <h2>Your latest checks</h2>
                        <RecentScans limit={5} onNavigate={onNavigate} />
                    </section>
                    <section>
                        <h2>{score.ready ? `Your score: ${score.score} of 100` : "No score yet"}</h2>
                        <p className="ns-quiet look-hint">{score.ready ? `Grade ${score.grade.label}. ${score.grade.desc}.` : `${totalScans} of ${MIN_SCANS_FOR_SCORE} checks done. The score starts after ${MIN_SCANS_FOR_SCORE}.`}</p>
                        <ul className="score-do">{todo.map((f) => <li key={f.label}><div><b>{f.action}</b><span>{f.label}</span></div>{f.path && <PageLink to={f.path} onNavigate={onNavigate} className="ns-link">Open</PageLink>}</li>)}</ul>
                        <p><PageLink to="/score" onNavigate={onNavigate} className="ns-link">See every point</PageLink></p>
                    </section>
                </div>
            </div>
        </>
    );
}
