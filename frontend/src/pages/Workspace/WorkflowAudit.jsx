// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Workflow Audit
// Check GitHub Actions workflows for script injection, unsafe use of fork
// code, unpinned actions and excess permissions. Public repositories are read
// from GitHub by the browser; the text goes to POST /workflow/audit
// (core/wfaudit.py), which parses it and never runs it.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { useAnalystMode } from "../../hooks/useLocalStorage";
import { BASE_URL } from "../../utils/api";
import {
    EXAMPLE_WORKFLOW, MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, VERDICT_META, isWorkflowFile, loadRepoWorkflows,
    locationLabel, parseRepo,
} from "../../utils/workflowAudit";

const SEVERITY_TONE = { high: "red", medium: "amber", low: "muted" };
const SHOWN_LOCATIONS = 5;

export default function WorkflowAudit() {
    const { colors } = useTheme();
    const [analyst] = useAnalystMode();
    const fileRef = useRef(null);
    const [repo, setRepo] = useState("");
    const [content, setContent] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    function reject(message) {
        setResult(null);
        setError(message);
    }

    // `load` returns {label, files, skipped}; every way of adding files goes through here.
    async function run(load) {
        if (loading) return;
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            const { label, files, skipped = 0 } = await load();
            const res = await fetch(`${BASE_URL}/workflow/audit`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ files }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail;
                throw new Error(detail ?? `Request failed (HTTP ${res.status})`);
            }
            setResult({ ...data, label, skipped });
        } catch (err) {
            setError(err.message || "Request failed. Is the backend running?");
        } finally {
            setLoading(false);
        }
    }

    function checkRepo(e) {
        e.preventDefault();
        const name = parseRepo(repo);
        if (!name) {
            reject("Enter a repository as owner/name or a github.com link.");
            return;
        }
        run(async () => ({ label: name, ...(await loadRepoWorkflows(name)) }));
    }

    function checkText(e) {
        e.preventDefault();
        if (content.trim()) run(async () => ({ label: "Pasted workflow", files: [{ name: "workflow.yml", content }] }));
    }

    function pickFiles(e) {
        const files = [...(e.target.files ?? [])].filter((f) => isWorkflowFile(f.name));
        e.target.value = "";
        if (!files.length) {
            reject("Choose .yml or .yaml files from .github/workflows.");
            return;
        }
        if (files.length > MAX_FILES || files.some((f) => f.size > MAX_FILE_BYTES)
            || files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
            reject(`Choose up to ${MAX_FILES} files, 512 KB each and 1 MB in total.`);
            return;
        }
        run(async () => ({
            label: files.length === 1 ? files[0].name : `${files.length} files`,
            files: await Promise.all(files.map(async (f) => ({ name: f.name, content: await f.text() }))),
        }));
    }

    const card = { background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "18px 20px" };
    const mono = { fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: colors.textMuted };
    const body = { fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.text, lineHeight: 1.55 };
    const tone = (t) => ({ red: colors.red, amber: colors.amber, muted: colors.textMuted }[t]);
    const h2 = { margin: "0 0 10px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text };
    const field = {
        boxSizing: "border-box", background: colors.bgSurface, color: colors.text, border: `1px solid ${colors.border}`,
        borderRadius: 8, padding: "10px 12px", fontFamily: "var(--font-mono)", fontSize: "0.8rem",
    };
    const primary = (off) => ({
        padding: "9px 18px", borderRadius: 8, border: `1px solid ${colors.accent}`, background: colors.accentSoft,
        color: colors.accent, fontFamily: "var(--font-body)", fontWeight: 600, cursor: off ? "not-allowed" : "pointer", opacity: off ? 0.6 : 1,
    });

    const meta = result ? VERDICT_META[result.verdict] : null;

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{ padding: "88px 32px 60px", maxWidth: 1000, margin: "0 auto", minHeight: "100vh" }}
        >
            <header style={{ marginBottom: 28, textAlign: "center" }}>
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 14px",
                    background: colors.accentSoft, border: `1px solid ${colors.accent}30`, borderRadius: 999, marginBottom: 16,
                }}>
                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: colors.accent }}>
                        Supply chain security
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Workflow Audit
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 600, margin: "0 auto", lineHeight: 1.6 }}>
                    Can a stranger run code in your GitHub Actions, or steal your secrets? Check your workflows for the
                    mistakes attackers look for, ranked by who can exploit them.
                </p>
            </header>

            <div style={{ ...card, marginBottom: 20 }}>
                <form onSubmit={checkRepo}>
                    <label htmlFor="wf-repo" style={{ ...mono, display: "block", marginBottom: 6 }}>Public GitHub repository</label>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                        <input id="wf-repo" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name"
                            autoComplete="off" spellCheck={false} style={{ ...field, flex: "1 1 240px", minWidth: 0 }} />
                        <button type="submit" disabled={loading || !repo.trim()} style={primary(loading || !repo.trim())}>
                            Check repository
                        </button>
                    </div>
                </form>

                <form onSubmit={checkText} style={{ marginTop: 18 }}>
                    <label htmlFor="wf-text" style={{ ...mono, display: "block", marginBottom: 6 }}>Or paste a workflow file</label>
                    <textarea id="wf-text" value={content} onChange={(e) => setContent(e.target.value)} rows={8} spellCheck={false}
                        placeholder={"on: push\njobs:\n  build: ..."} style={{ ...field, width: "100%", resize: "vertical", lineHeight: 1.5 }} />
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
                        <button type="submit" disabled={loading || !content.trim()} style={primary(loading || !content.trim())}>
                            Check workflow
                        </button>
                        <button type="button" disabled={loading} onClick={() => fileRef.current?.click()} style={{
                            padding: "9px 14px", borderRadius: 8, border: `1px solid ${colors.border}`, background: "transparent",
                            color: colors.text, fontFamily: "var(--font-body)", cursor: "pointer",
                        }}>
                            Upload files
                        </button>
                        <input ref={fileRef} type="file" multiple accept=".yml,.yaml" aria-label="Workflow files" onChange={pickFiles} style={{ display: "none" }} />
                        <button type="button" onClick={() => { setContent(EXAMPLE_WORKFLOW); setResult(null); setError(null); }}
                            style={{ background: "none", border: "none", color: colors.textSub, cursor: "pointer", fontFamily: "var(--font-body)", fontSize: "0.8rem", textDecoration: "underline" }}>
                            Load an example
                        </button>
                    </div>
                </form>
                <p style={{ ...mono, margin: "12px 0 0" }}>
                    Your browser reads public repositories directly from GitHub. The workflow text is sent to Sentinel&apos;s
                    server to be checked; it is never run or stored.
                </p>
            </div>

            {loading && <p role="status" style={{ ...mono, textAlign: "center" }}>Checking workflows…</p>}
            {error && <p role="alert" style={{ ...body, color: colors.red }}>{error}</p>}

            {result && meta && (
                <section aria-label="Result" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div role="status" style={{ ...card, borderColor: `${tone(meta.tone)}80` }}>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.35rem", fontWeight: 900, color: tone(meta.tone) }}>
                            {meta.label}
                        </div>
                        <p style={{ ...body, margin: "6px 0 0", overflowWrap: "anywhere" }}>
                            {result.label}: {result.files.length} workflow{result.files.length === 1 ? "" : "s"} checked.{" "}
                            {result.counts.high} high, {result.counts.medium} medium, {result.counts.low} low.
                        </p>
                        {result.skipped > 0 && (
                            <p style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>
                                {result.skipped} file{result.skipped === 1 ? " was" : "s were"} skipped because of the size and count limits.
                            </p>
                        )}
                        {result.errors.map((e) => (
                            <p key={e.file} style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>{e.file} was not checked: {e.error}</p>
                        ))}
                        {result.files.flatMap((f) => f.notes.map((n) => (
                            <p key={f.file + n} style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>{f.file}: {n}</p>
                        )))}
                    </div>

                    {result.findings.length > 0 && (
                        <div style={card}>
                            <h2 style={h2}>What to fix, most serious first</h2>
                            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                                {result.findings.map((f) => {
                                    const { locations, count } = f.evidence;
                                    return (
                                        <li key={f.id} style={{ padding: "10px 12px", background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                                            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                                <span style={{
                                                    fontFamily: "var(--font-accent)", fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.06em",
                                                    textTransform: "uppercase", color: tone(SEVERITY_TONE[f.severity]),
                                                    border: `1px solid ${tone(SEVERITY_TONE[f.severity])}55`, borderRadius: 999, padding: "2px 8px",
                                                }}>{f.severity}</span>
                                                <span style={{ ...body, fontWeight: 700 }}>{f.title}</span>
                                                {count > 1 && <span style={mono}>{count} places</span>}
                                            </div>
                                            <p style={{ ...body, margin: "6px 0 0", fontSize: "0.8rem", color: colors.textSub }}>{f.explanation}</p>
                                            <p style={{ ...body, margin: "6px 0 0", fontSize: "0.8rem" }}><strong>Fix:</strong> {f.recommendation}</p>
                                            <ul style={{ ...mono, listStyle: "none", margin: "8px 0 0", padding: 0 }}>
                                                {locations.slice(0, SHOWN_LOCATIONS).map((l, i) => (
                                                    <li key={i} style={{ marginTop: 3, wordBreak: "break-word" }}>
                                                        {locationLabel(l)}: <code style={{ color: colors.text }}>{l.code}</code>
                                                    </li>
                                                ))}
                                            </ul>
                                            {count > SHOWN_LOCATIONS && (
                                                <details style={{ marginTop: 4 }} open={analyst}>
                                                    <summary style={{ ...mono, cursor: "pointer" }}>Show more places</summary>
                                                    <ul style={{ ...mono, listStyle: "none", margin: 0, padding: 0 }}>
                                                        {locations.slice(SHOWN_LOCATIONS).map((l, i) => (
                                                            <li key={i} style={{ marginTop: 3, wordBreak: "break-word" }}>{locationLabel(l)}: <code>{l.code}</code></li>
                                                        ))}
                                                        {count > locations.length && <li>and {count - locations.length} more</li>}
                                                    </ul>
                                                </details>
                                            )}
                                            <div style={{ ...mono, marginTop: 6 }}>Confidence {f.confidence}: {f.confidence_reason}</div>
                                            {f.false_positive_notes && <div style={{ ...mono, marginTop: 4 }}>Note: {f.false_positive_notes}</div>}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    <p style={{ ...mono, margin: 0 }}>{result.limitations}</p>
                </section>
            )}
        </motion.div>
    );
}
