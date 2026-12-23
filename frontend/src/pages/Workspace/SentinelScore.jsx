// Sentinel Score: one number from the checks in this browser, with every point shown.

import { useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import PageLink from "../../components/Shell/PageLink";
import { scoreSteps } from "../../utils/records";
import { MIN_SCANS_FOR_SCORE, calculateScore, readScoreData } from "../../utils/scoreEngine";
import "./score.css";

const RULES = [
    ["Goes up", "Recent scans, clean results, and using the vulnerability, look-alike domain and QR checks."],
    ["Goes down", "Critical, dangerous or suspicious results, and long gaps without a scan."],
    ["Not measured", "Your devices, accounts and network. The score only knows what was checked here."],
];

/** From 100 to the score, one bar for each reason. */
function Steps({ result }) {
    const steps = scoreSteps(result.factors);
    const max = Math.max(100, ...steps.map((s) => s.to));
    const at = (n) => `${(Math.max(0, n) / max) * 100}%`;
    const raw = steps.at(-1)?.to ?? 100;
    return (
        <section className="ns-lit score-sheet" style={{ "--hundred": at(100) }}>
            <div className="ns-cap"><h2>How 100 became {result.score}</h2><span>Points</span></div>
            <ol className="score-steps">
                <li><div><b>Start</b></div><div className="score-bar" aria-hidden="true"><i style={{ left: 0, width: at(100) }} /></div><span>100</span></li>
                {steps.map((s) => (
                    <li key={s.label}>
                        <div><b>{s.label}</b><span>{s.desc}</span></div>
                        <div className="score-bar" aria-hidden="true"><i data-tone={s.points < 0 ? "down" : "up"} style={{ left: at(Math.min(s.from, s.to)), width: `${(Math.abs(s.points) / max) * 100}%` }} /></div>
                        <span>{s.points > 0 ? `+${s.points}` : `−${-s.points}`}</span>
                    </li>
                ))}
                <li data-end=""><div><b>Your score</b>{raw !== result.score && <span>Kept between 0 and 100</span>}</div><div className="score-bar" aria-hidden="true"><i style={{ left: 0, width: at(result.score) }} /></div><span>{result.score}</span></li>
            </ol>
        </section>
    );
}

export default function SentinelScore({ onNavigate }) {
    const [result, setResult] = useState(() => calculateScore(readScoreData()));
    const { ready, score, grade, stats, factors } = result;
    const todo = factors.filter((f) => f.action);
    const left = MIN_SCANS_FOR_SCORE - stats.totalScans;
    const facts = [["Checks kept", stats.totalScans], ["Critical", stats.criticalFound], ["Dangerous", stats.dangerousFound], ["Suspicious", stats.suspiciousFound], ["Safe", stats.safeFound], ["Days since the last check", stats.daysSinceScan ?? "No checks yet"]];
    return (
        <>
            <VerdictHead scale={false} title={ready ? `${score} out of 100` : `${left} more ${left === 1 ? "check" : "checks"} until your score`}>
                <p>{ready ? `Grade ${grade.label}. ${grade.desc}.` : `${stats.totalScans} of ${MIN_SCANS_FOR_SCORE} done. A score from fewer would say nothing.`} It comes only from what you checked in this browser.</p>
                <div className="look-again">
                    {!ready && <PageLink to="/scanner" onNavigate={onNavigate} className="ns-btn">Check something</PageLink>}
                    <button type="button" className="ns-btn" data-quiet="" onClick={() => setResult(calculateScore(readScoreData()))}>Work it out again</button>
                </div>
            </VerdictHead>
            <div className="ns-work">
                {ready && <Steps result={result} />}
                <div className="ns-two">
                    {ready && (
                        <section>
                            <h2>{todo.length ? "What would raise it" : "Nothing is pulling it down"}</h2>
                            {todo.length === 0 && <p className="ns-quiet look-hint">Keep checking things you are unsure about.</p>}
                            <ul className="score-do">
                                {todo.map((f) => (
                                    <li key={f.label}><div><b>{f.action}</b><span>{f.label}</span></div>{f.path && <PageLink to={f.path} onNavigate={onNavigate} className="ns-link">Open</PageLink>}</li>
                                ))}
                            </ul>
                        </section>
                    )}
                    <section>
                        <h2>Your checks</h2>
                        <dl className="score-plain ns-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                    </section>
                    {!ready && <Rules />}
                </div>
                {ready && <Rules />}
            </div>
        </>
    );
}

function Rules() {
    return (
        <section>
            <h2>What counts</h2>
            <dl className="score-plain">{RULES.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        </section>
    );
}
