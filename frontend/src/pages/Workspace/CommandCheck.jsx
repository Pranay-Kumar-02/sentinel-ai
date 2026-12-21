// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Command Check (ClickFix)
// Paste a command a web page asked you to run; see what it would do before
// anyone runs it. Backend: POST /cmd/check (core/cmdcheck.py). The command is
// read as text only: it is never run and nothing it names is fetched.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { BASE_URL } from "../../utils/api";
import {
    CONTEXT_OPTIONS, EXAMPLE_COMMAND, MAX_COMMAND_CHARS, VERDICT_META, defangText, describeSteps,
} from "../../utils/cmdCheck";

const SEVERITY_TONE = { critical: "red", high: "red", medium: "amber", low: "muted", info: "muted" };

export default function CommandCheck() {
    const { colors } = useTheme();
    const [command, setCommand] = useState("");
    const [context, setContext] = useState("told_by_page");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    async function check(e) {
        e?.preventDefault();
        const text = command.trim();
        if (!text || loading) return;
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            const res = await fetch(`${BASE_URL}/cmd/check`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ command: text, context }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
                throw new Error(detail ?? `Request failed (HTTP ${res.status})`);
            }
            setResult(data);
        } catch (err) {
            setError(err.message || "Request failed. Is the backend running?");
        } finally {
            setLoading(false);
        }
    }

    const card = { background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "18px 20px" };
    const mono = { fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: colors.textMuted };
    const body = { fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.text, lineHeight: 1.55 };
    const tone = (t) => ({ red: colors.red, amber: colors.amber, green: colors.green, muted: colors.textMuted }[t]);
    const h2 = { margin: "0 0 10px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text };

    const meta = result ? VERDICT_META[result.verdict] : null;
    const steps = describeSteps(result?.steps);
    const ind = result?.indicators;
    const hasIndicators = ind && (ind.urls.length || ind.hosts.length || ind.ips.length);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{ padding: "88px 32px 60px", maxWidth: 900, margin: "0 auto", minHeight: "100vh" }}
        >
            <header style={{ marginBottom: 28, textAlign: "center" }}>
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 14px",
                    background: colors.redSoft ?? colors.accentSoft, border: `1px solid ${colors.red}30`, borderRadius: 999, marginBottom: 16,
                }}>
                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: colors.red }}>
                        Fake CAPTCHA protection
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Command Check
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 600, margin: "0 auto", lineHeight: 1.6 }}>
                    Did a web page, “verification” box or support call ask you to paste something into Run, PowerShell or
                    Terminal? Paste it here first and see what it would really do.
                </p>
            </header>

            <form onSubmit={check} style={{ ...card, marginBottom: 20 }}>
                <label htmlFor="cmd-input" style={{ ...mono, display: "block", marginBottom: 6 }}>
                    The command you were asked to run
                </label>
                <textarea
                    id="cmd-input"
                    value={command}
                    onChange={(e) => setCommand(e.target.value.slice(0, MAX_COMMAND_CHARS))}
                    placeholder="Paste it here (Ctrl+V). Do not press Enter in the Run box."
                    rows={5}
                    spellCheck={false}
                    autoComplete="off"
                    style={{
                        width: "100%", boxSizing: "border-box", resize: "vertical", background: colors.bgSurface, color: colors.text,
                        border: `1px solid ${colors.border}`, borderRadius: 8, padding: "10px 12px",
                        fontFamily: "var(--font-mono)", fontSize: "0.8rem", lineHeight: 1.5,
                    }}
                />
                <fieldset style={{ border: "none", padding: 0, margin: "12px 0 0" }}>
                    <legend style={{ ...mono, marginBottom: 6 }}>Where did it come from?</legend>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        {CONTEXT_OPTIONS.map((o) => (
                            <label key={o.value} style={{ ...body, display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                                <input type="radio" name="cmd-context" value={o.value} checked={context === o.value}
                                    onChange={() => setContext(o.value)} />
                                {o.label}
                            </label>
                        ))}
                    </div>
                </fieldset>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14, alignItems: "center" }}>
                    <button type="submit" disabled={loading || !command.trim()} style={{
                        padding: "9px 18px", borderRadius: 8, border: `1px solid ${colors.accent}`, background: colors.accentSoft,
                        color: colors.accent, fontFamily: "var(--font-body)", fontWeight: 600,
                        cursor: loading || !command.trim() ? "not-allowed" : "pointer", opacity: loading || !command.trim() ? 0.6 : 1,
                    }}>
                        {loading ? "Checking…" : "Check command"}
                    </button>
                    <button type="button" onClick={() => { setCommand(EXAMPLE_COMMAND); setContext("told_by_page"); setResult(null); }}
                        style={{ background: "none", border: "none", color: colors.textSub, cursor: "pointer", fontFamily: "var(--font-body)", fontSize: "0.8rem", textDecoration: "underline" }}>
                        Try a harmless example
                    </button>
                </div>
                <p style={{ ...mono, margin: "10px 0 0" }}>
                    Read as text only. Sentinel never runs the command and never opens the links in it.
                </p>
            </form>

            {error && <p role="alert" style={{ ...body, color: colors.red }}>{error}</p>}

            {result && meta && (
                <section aria-label="Result" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div role="status" style={{ ...card, borderColor: `${tone(meta.tone)}80` }}>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.35rem", fontWeight: 900, color: tone(meta.tone) }}>
                            {meta.label}
                        </div>
                        <p style={{ ...body, margin: "6px 0 0" }}>{result.summary}</p>
                        <p style={{ ...body, margin: "10px 0 0", color: colors.textSub }}>{result.advice}</p>
                        {result.truncated && (
                            <p style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>
                                Only the first {MAX_COMMAND_CHARS.toLocaleString()} characters were checked.
                            </p>
                        )}
                    </div>

                    {steps.length > 0 && (
                        <div style={card}>
                            <h2 style={h2}>What it would do</h2>
                            <ol style={{ ...body, margin: 0, paddingLeft: 20 }}>
                                {steps.map((s) => <li key={s}>{s}</li>)}
                            </ol>
                        </div>
                    )}

                    {result.findings.length > 0 && (
                        <div style={card}>
                            <h2 style={h2}>Why</h2>
                            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                                {result.findings.map((f) => (
                                    <li key={f.id} style={{ padding: "10px 12px", background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                            <span style={{
                                                fontFamily: "var(--font-accent)", fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.06em",
                                                textTransform: "uppercase", color: tone(SEVERITY_TONE[f.severity]),
                                                border: `1px solid ${tone(SEVERITY_TONE[f.severity])}55`, borderRadius: 999, padding: "2px 8px",
                                            }}>{f.severity}</span>
                                            <span style={{ ...body, fontWeight: 700 }}>{f.title}</span>
                                        </div>
                                        <p style={{ ...body, margin: "6px 0 0", fontSize: "0.8rem", color: colors.textSub }}>{f.explanation}</p>
                                        <div style={{ ...mono, marginTop: 6, wordBreak: "break-all" }}>
                                            Matched: <code>{defangText(f.entity)}</code> · confidence {f.confidence}: {f.confidence_reason}
                                        </div>
                                        {f.false_positive_notes && <div style={{ ...mono, marginTop: 4 }}>Note: {f.false_positive_notes}</div>}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {result.decoded_layers.length > 0 && (
                        <div style={card}>
                            <h2 style={h2}>Hidden instructions, decoded</h2>
                            {result.decoded_layers.map((l, i) => (
                                <details key={i} open={i === 0} style={{ marginTop: i ? 8 : 0 }}>
                                    <summary style={{ ...body, cursor: "pointer" }}>Layer {i + 1}: {l.kind}</summary>
                                    <pre style={{
                                        ...mono, fontSize: "0.75rem", color: colors.text, whiteSpace: "pre-wrap", wordBreak: "break-all",
                                        background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8, padding: 10, margin: "6px 0 0",
                                    }}>{defangText(l.decoded)}</pre>
                                </details>
                            ))}
                        </div>
                    )}

                    {hasIndicators && (
                        <div style={card}>
                            <h2 style={h2}>Addresses it contacts</h2>
                            <p style={{ ...mono, margin: "0 0 8px" }}>Shown defanged ([.]) so they cannot be clicked. Useful for your IT or security team.</p>
                            <ul style={{ ...mono, fontSize: "0.78rem", color: colors.text, margin: 0, paddingLeft: 18, wordBreak: "break-all" }}>
                                {[...ind.urls, ...ind.hosts.filter((h) => !ind.urls.some((u) => u.includes(h))), ...ind.ips]
                                    .map((x) => <li key={x}>{x}</li>)}
                            </ul>
                        </div>
                    )}

                    {result.verdict !== "UNKNOWN" && (
                        <div style={{ ...card, borderColor: `${colors.amber}60` }}>
                            <h2 style={h2}>If you already ran it</h2>
                            <ol style={{ ...body, margin: 0, paddingLeft: 20 }}>
                                <li>Disconnect the computer from the internet (Wi-Fi off or cable out).</li>
                                <li>On a work computer, tell your IT or security team now and give them the addresses above.</li>
                                <li>Run a full scan with your antivirus (Microsoft Defender: Virus &amp; threat protection → Scan options → Full scan).</li>
                                <li>From a different, clean device, change the passwords for email, banking and any saved browser logins, and sign out other sessions.</li>
                            </ol>
                        </div>
                    )}

                    <p style={{ ...mono, margin: 0 }}>{result.limitations}</p>
                </section>
            )}
        </motion.div>
    );
}
