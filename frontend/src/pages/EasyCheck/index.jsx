// Is this safe?: the Threat Scanner's own check, told in plain words and large
// type for someone who is not technical. It can read the answer aloud.

import { useEffect, useRef, useState } from "react";
import GoogleAdvisory from "../../components/Evidence/GoogleAdvisory";
import VerdictHead from "../../components/Evidence/VerdictHead";
import SourceForm from "../../components/Lookup/SourceForm";
import Steps from "../../components/Lookup/Steps";
import Waiting from "../../components/Lookup/Waiting";
import { SCAN_TYPES, useAnalysis } from "../../hooks/useAnalysis";
import { useAnalystMode } from "../../hooks/useLocalStorage";
import { BASE_URL } from "../../utils/api";
import { analysisMode, ruleFindings, verdictConfidence } from "../../utils/analysisMode";
import { calculateRiskScore, confidenceLabel, normalizeVerdict } from "../../utils/riskCalculator";
import { reportView } from "../../utils/reportView";
import { fileCheck, inApp, takeShared } from "../../utils/shared";
import "./easy.css";

const SAY = {
    SAFE: ["This looks safe", "We found no warning signs.", ["Still, never share a code, password or bank PIN with anyone who messages or calls you."]],
    SUSPICIOUS: ["Be careful with this", "A few things about it do not look right.", ["Do not tap any links in it yet.", "Ask a family member to look at it with you.", "If it claims to be your bank, call the number on your bank card, not a number in the message."]],
    DANGEROUS: ["This looks dangerous", "It has the signs of a scam.", ["Do not tap any links in it.", "Do not share codes, passwords or bank details.", "Delete the message, or block whoever sent it."]],
    CRITICAL: ["This is dangerous", "It closely matches known scams.", ["Do not tap anything in it.", "Do not share any personal or bank information.", "Delete it and block the sender now."]],
    UNKNOWN: ["We are not sure", "There was not enough to give a clear answer.", ["To be safe, ask a family member, or contact the company on a number you already know is real."]],
};

/** Plain reasons from the signals that really fired. Without AI, the rule findings say it themselves. */
function reasons(result) {
    const findings = ruleFindings(result) ?? [];
    if (analysisMode(result).mode === "rules_only" && findings.length) return findings.slice(0, 4).map((f) => f.explanation);
    const c = calculateRiskScore(result).components ?? {};
    const list = [
        c.urgency >= 10 && "It is trying to rush you.",
        c.brand >= 10 && "It pretends to be a company or bank you trust.",
        c.virusTotal > 0 && "Security scanners have marked this as dangerous before.",
        c.safeBrowsing > 0 && "Google's safety list warns about this.",
        c.typosquatting > 0 && "The web address is a fake copy of a real one.",
        c.domainAge >= 5 && "The website was created only recently.",
        c.infrastructure > 0 && "It hides where it really comes from.",
    ].filter(Boolean);
    if (c.urls > 0 && list.length < 2) list.push("It contains links you should not tap.");
    // The model's own signs fill in when the measured signals say little.
    const ai = result.llm_analysis?.ai_analysis;
    if (list.length < 2 && ai && (ai.ai_status ?? "ok") === "ok" && normalizeVerdict(reportView(result).verdict) !== "SAFE") list.push(...(ai.key_indicators ?? ai.red_flags ?? []).slice(0, 3).map(String));
    return list;
}

function ReadAloud({ text }) {
    const [on, setOn] = useState(false);
    const speech = window.speechSynthesis;
    useEffect(() => () => speech?.cancel(), [speech]);
    if (!speech) return null;
    const toggle = () => {
        speech.cancel();
        if (on) return setOn(false);
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.92;
        u.onend = u.onerror = () => setOn(false);
        speech.speak(u);
        return setOn(true);
    };
    return <button type="button" className="ns-btn" data-quiet="" aria-pressed={on} onClick={toggle}>{on ? "Stop reading" : "Read this aloud"}</button>;
}

function Details({ result, verdict }) {
    const [analyst] = useAnalystMode();
    const mode = analysisMode(result);
    const llm = result.llm_analysis ?? result;
    const words = mode.mode === "rules_only" ? llm.rule_assessment?.explanation : (llm.ai_analysis?.explanation ?? llm.explanation ?? llm.reasoning);
    const confidence = verdictConfidence(result);
    const score = calculateRiskScore(result);
    return (
        <details open={analyst}>
            <summary>Technical details</summary>
            <p>Verdict: {verdict}. Risk score: {score.total} of 100 ({score.riskLevel}).{confidence !== null && ` Confidence: ${confidence}% (${confidenceLabel(confidence)}).`}</p>
            {mode.notice && <p>{mode.notice}</p>}
            {words && <p>{words}</p>}
        </details>
    );
}

/** Passes the answer on, to warn the family. The checked message itself is not included. */
function PassOn({ title, sub, todo }) {
    if (!navigator.share) return null;
    const text = `${title}. ${sub}\n${todo.join("\n")}\nChecked with Sentinel AI: ${window.location.origin}/easy`;
    return <button type="button" className="ns-btn" data-quiet="" onClick={() => navigator.share({ text }).catch(() => {})}>Send this answer to someone</button>;
}

/** An app that came as a file. It is named here and nowhere else: not opened, not sent. */
function AndroidApp({ name, onAgain }) {
    return (
        <div className="easy">
            <VerdictHead verdict="SUSPICIOUS" title="Do not install this">
                <p><b className="easy-name">{name}</b> is an app for Android, not a document or a picture. Sentinel did not open it or send it anywhere, so it cannot tell you what is inside.</p>
                <div className="look-again"><button type="button" className="ns-btn" onClick={onAgain}>Check another</button></div>
            </VerdictHead>
            <div className="ns-work">
                <div className="ns-two">
                    <section className="ns-lit easy-why">
                        <h2>Why</h2>
                        <ul>
                            <li>Scammers send apps that look like a traffic fine, a gas bill, a wedding invitation or a bank update.</li>
                            <li>Once installed, such an app can read your messages and the codes your bank sends you.</li>
                            <li>It can come from someone you know, because their phone was tricked first.</li>
                        </ul>
                    </section>
                    <div className="easy-do"><Steps title="What to do" items={["Delete the file. Get apps only from the Play Store.", "Ask the sender by phone call whether they meant to send it.", "Already installed it? Turn on flight mode, remove the app, then call your bank from another phone."]} /></div>
                </div>
            </div>
        </div>
    );
}

const TABS = [{ id: "text", label: "A message" }, { id: "file", label: "A screenshot or file" }];
const FILES = "image/png,image/jpeg,image/webp,image/bmp,.pdf,.docx,.docm,.dotx,.dotm,.apk";

export default function EasyCheck() {
    const { analyze, result, error, isLoading, isError, startedAt, reset, cancelScan } = useAnalysis();
    const [tab, setTab] = useState("text");
    const [text, setText] = useState("");
    const [app, setApp] = useState(null);
    const [note, setNote] = useState(null);
    const last = useRef(null);
    const tries = useRef(0);
    const lost = isError && /could not be reached/.test(error ?? "");

    function check(value, type) {
        last.current = [value, type];
        tries.current = 0;
        setNote(null);
        window.scrollTo({ top: 0, behavior: "instant" });
        analyze(value, type, { runOsint: true });
    }
    /** Returns false when the file was not sent. */
    function take(given) {
        const { file, type, app: name, problem } = fileCheck(given);
        setNote(problem ?? null);
        setApp(name ?? null);
        if (file) check(file, type);
        return Boolean(file);
    }
    function again() {
        reset();
        setText("");
        setApp(null);
        setNote(null);
    }
    async function paste() {
        try {
            const words = await navigator.clipboard.readText();
            setText(words);
            setNote(words.trim() ? null : "Nothing is copied yet. Copy the message first, then come back.");
        } catch {
            setNote("Your phone did not allow that. Press and hold in the box, then choose Paste.");
        }
    }

    const start = useRef(null);
    const retry = useRef(null);
    useEffect(() => {
        start.current = (item) => {
            if (!item) return;
            if (item.failed) { setNote("What you shared did not arrive. Copy it and paste it here."); return; }
            if (item.file) {
                setTab("file");
                if (take(item.file) && item.more > 0) setNote(`Only the first of ${item.more + 1} files is checked. Share the others one at a time.`);
                return;
            }
            setText(item.text);
            // Another website could also send something here, so only the app itself starts a check on its own.
            if (inApp()) check(item.text, item.type);
        };
        retry.current = () => analyze(...last.current, { runOsint: true });
    });
    useEffect(() => { takeShared().then((item) => start.current(item)); }, []);
    // Without a connection the check starts again by itself, a few times at most, once the
    // server answers. Phones say "online" too early or not at all, so the server is asked.
    useEffect(() => {
        if (!lost || tries.current >= 3) return undefined;
        let timer, over = false;
        const ask = async () => {
            clearTimeout(timer);
            const ok = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
            if (over) return;
            if (ok) { tries.current += 1; retry.current(); } else timer = setTimeout(ask, 5000);
        };
        timer = setTimeout(ask, 3000);
        window.addEventListener("online", ask);
        return () => { over = true; clearTimeout(timer); window.removeEventListener("online", ask); };
    }, [lost, startedAt]); // startedAt: a try that failed at once must count as a new one

    if (app) return <AndroidApp name={app} onAgain={again} />;

    if (result) {
        const raw = result.master_verdict ?? result.overall_verdict ?? result.verdict ?? result.llm_analysis?.verdict ?? "UNKNOWN";
        const verdict = normalizeVerdict(raw);
        const [title, sub, todo] = SAY[verdict] ?? SAY.UNKNOWN;
        const why = reasons(result);
        return (
            <div className="easy">
                <VerdictHead verdict={verdict} title={title}>
                    <p>{sub}</p>
                    <div className="look-again">
                        <button type="button" className="ns-btn" onClick={again}>Check another</button>
                        <ReadAloud text={[title, sub.replace(/\.$/, ""), ...why, ...todo].map((s) => s.replace(/\.$/, "")).join(". ")} />
                        <PassOn title={title} sub={sub} todo={todo} />
                    </div>
                </VerdictHead>
                <div className="ns-work">
                    {note && <p role="status" className="easy-note">{note}</p>}
                    <div className="ns-two">
                        <section className="ns-lit easy-why">
                            <h2>Why</h2>
                            {why.length ? <ul>{why.map((r) => <li key={r}>{r}</li>)}</ul> : <p>None of the usual scam signs are in it.</p>}
                        </section>
                        <div className="easy-do"><Steps title="What to do" items={todo} /></div>
                    </div>
                    <GoogleAdvisory show={(result.osint_results ?? []).some((o) => o.safe_browsing?.is_dangerous)} />
                    <Details result={result} verdict={verdict} />
                </div>
            </div>
        );
    }
    return (
        <div className="easy">
            <VerdictHead title="Is this safe?">
                <p>Paste a message, or add a screenshot or file. You get a plain answer.</p>
            </VerdictHead>
            <div className="ns-work">
                {isLoading ? <Waiting since={startedAt} onCancel={cancelScan}>Checking it for you.</Waiting> : (
                    <div className="ns-two">
                        <div>
                            {isError && (lost ? (
                                <div className="look-error" role="alert"><h2>No connection to Sentinel</h2><p>Nothing is lost. Keep this page open and it is checked as soon as the connection is back. Until then, do not tap anything in the message.</p></div>
                            ) : (
                                <div className="look-error" role="alert"><h2>It could not be checked right now</h2><p>{error}. Try again in a moment. Until then, ask someone you trust before you tap anything.</p></div>
                            ))}
                            {note && <p role="status" className="easy-note">{note}</p>}
                            <SourceForm
                                key={tab} tabs={TABS} tab={tab} onTab={setTab} mode={tab === "text" ? "text" : "files"}
                                label={tab === "text" ? "The message or link" : "A picture of a message, an email or a website, or a PDF or Word file"}
                                value={text} onChange={setText} rows={6} placeholder="Paste it here" button="Check if this is safe"
                                onSubmit={(t) => check(t, SCAN_TYPES.MESSAGE)}
                                sample={tab === "text" && navigator.clipboard?.readText ? { label: "Paste", onClick: paste } : undefined}
                                onFiles={tab === "file" ? ([f]) => take(f) : undefined}
                                picks={tab === "file" ? [{ label: "Choose a screenshot or file", accept: FILES }] : []}
                            />
                        </div>
                        <div className="easy-do"><Steps title="While you wait or wonder" items={["Do not tap links in the message.", "Do not call a number given in it.", "Nobody honest will mind if you check first."]} /></div>
                    </div>
                )}
            </div>
        </div>
    );
}
