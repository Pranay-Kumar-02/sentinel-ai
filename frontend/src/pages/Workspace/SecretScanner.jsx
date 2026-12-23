// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Secret Scanner
// Find passwords, API keys and private keys in text, files or a public
// repository. Everything runs in this browser tab (utils/secretScan.js): there
// is no backend call, and results only ever hold a masked preview.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { useAnalystMode } from "../../hooks/useLocalStorage";
import { parseRepo } from "../../utils/workflowAudit";
import { MAX_TEXT, redact, scanText } from "../../utils/secretScan";
import { MAX_FILES, MAX_REPO_FILES, exampleText, groupFindings, loadRepoFiles, readLocalFiles, summarise } from "../../utils/secretSources";

const SEVERITY_TONE = { high: "red", medium: "amber", low: "muted" };
const SHOWN_PLACES = 5;
const MAX_PLACES = 200;

const placeLabel = (f) => (f.file ? `${f.file}, line ${f.line}` : `Line ${f.line}`);

export default function SecretScanner() {
    const { colors } = useTheme();
    const [analyst] = useAnalystMode();
    const fileRef = useRef(null);
    const folderRef = useRef(null);
    const [repo, setRepo] = useState("");
    const [content, setContent] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [copied, setCopied] = useState("");

    function reject(message) {
        setResult(null);
        setError(message);
    }

    // `load` returns {label, files, skipped, partial}; every source goes through here.
    async function run(load) {
        if (loading) return;
        setLoading(true);
        setError(null);
        setResult(null);
        setCopied("");
        try {
            const { label, files, skipped = 0, partial = false, pasted = false } = await load();
            if (!files.length) throw new Error("There are no text files to check there.");
            const findings = [];
            for (let i = 0; i < files.length; i++) {
                findings.push(...scanText(files[i].text, files[i].name));
                if (i % 20 === 19) await new Promise((r) => setTimeout(r)); // keep the page responsive
            }
            setResult({ label, findings, checked: files.length, skipped, partial, safe: pasted && findings.length ? redact(files[0].text, findings) : null });
        } catch (err) {
            setError(err.message || "The check could not be finished.");
        } finally {
            setLoading(false);
        }
    }

    function checkText(e) {
        e.preventDefault();
        if (!content.trim()) return;
        if (content.length > MAX_TEXT) {
            reject("That is more than 2 MB of text. Save it as smaller files and choose those instead.");
            return;
        }
        run(async () => ({ label: "Pasted text", files: [{ name: "", text: content }], pasted: true }));
    }

    function checkRepo(e) {
        e.preventDefault();
        const name = parseRepo(repo);
        if (!name) {
            reject("Enter a repository as owner/name or a github.com link.");
            return;
        }
        run(async () => ({ label: name, ...(await loadRepoFiles(name)) }));
    }

    function pickFiles(e) {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length) run(async () => ({ label: files.length === 1 ? files[0].name : "Your files", ...(await readLocalFiles(files)) }));
    }

    async function copySafe() {
        try {
            await navigator.clipboard.writeText(result.safe);
            setCopied("Copied. Read it through before you share it.");
        } catch {
            setCopied("Your browser blocked copying. Select the text below instead.");
        }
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
    const secondary = {
        padding: "9px 14px", borderRadius: 8, border: `1px solid ${colors.border}`, background: "transparent",
        color: colors.text, fontFamily: "var(--font-body)", cursor: "pointer",
    };

    const meta = result ? summarise(result.findings) : null;
    const groups = result ? groupFindings(result.findings) : [];
    const place = (f) => (
        <li key={`${f.file}:${f.start}`} style={{ marginTop: 3, wordBreak: "break-word" }}>
            {placeLabel(f)}: <code style={{ color: colors.text }}>{f.preview}</code> {f.reason}
        </li>
    );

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
                        Stays in your browser
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Secret Scanner
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 600, margin: "0 auto", lineHeight: 1.6 }}>
                    Find passwords, API keys and private keys before you share a file, publish code or paste a log into an
                    AI chat, and see how to revoke the ones that already leaked.
                </p>
            </header>

            <div style={{ ...card, marginBottom: 20 }}>
                <form onSubmit={checkText}>
                    <label htmlFor="ss-text" style={{ ...mono, display: "block", marginBottom: 6 }}>Text, code or a log</label>
                    <textarea id="ss-text" value={content} onChange={(e) => setContent(e.target.value)} rows={8} spellCheck={false} autoComplete="off"
                        placeholder="Paste it here" style={{ ...field, width: "100%", resize: "vertical", lineHeight: 1.5 }} />
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
                        <button type="submit" disabled={loading || !content.trim()} style={primary(loading || !content.trim())}>
                            Check text
                        </button>
                        <button type="button" disabled={loading} onClick={() => fileRef.current?.click()} style={secondary}>Choose files</button>
                        <button type="button" disabled={loading} onClick={() => folderRef.current?.click()} style={secondary}>Choose a folder</button>
                        <input ref={fileRef} type="file" multiple aria-label="Files to check" onChange={pickFiles} style={{ display: "none" }} />
                        <input ref={folderRef} type="file" webkitdirectory="" aria-label="Folder to check" onChange={pickFiles} style={{ display: "none" }} />
                        <button type="button" onClick={() => { setContent(exampleText()); setResult(null); setError(null); }}
                            style={{ background: "none", border: "none", color: colors.textSub, cursor: "pointer", fontFamily: "var(--font-body)", fontSize: "0.8rem", textDecoration: "underline" }}>
                            Load an example
                        </button>
                    </div>
                </form>

                <form onSubmit={checkRepo} style={{ marginTop: 18 }}>
                    <label htmlFor="ss-repo" style={{ ...mono, display: "block", marginBottom: 6 }}>Or a public GitHub repository</label>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                        <input id="ss-repo" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name"
                            autoComplete="off" spellCheck={false} style={{ ...field, flex: "1 1 240px", minWidth: 0 }} />
                        <button type="submit" disabled={loading || !repo.trim()} style={primary(loading || !repo.trim())}>
                            Check repository
                        </button>
                    </div>
                </form>
                <p style={{ ...mono, margin: "12px 0 0" }}>
                    Your text and files are checked inside this browser tab and are never sent to Sentinel or anyone else.
                    Public repositories are read directly from GitHub, up to {MAX_REPO_FILES} files.
                </p>
            </div>

            {loading && <p role="status" style={{ ...mono, textAlign: "center" }}>Checking for secrets…</p>}
            {error && <p role="alert" style={{ ...body, color: colors.red }}>{error}</p>}

            {result && meta && (
                <section aria-label="Result" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div role="status" style={{ ...card, borderColor: `${tone(meta.tone)}80` }}>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: "1.35rem", fontWeight: 900, color: tone(meta.tone) }}>
                            {meta.label}
                        </div>
                        <p style={{ ...body, margin: "6px 0 0", overflowWrap: "anywhere" }}>
                            {result.checked === 1 ? `${result.label} checked.` : `${result.label}: ${result.checked} files checked.`}
                            {result.findings.length === 0 && " This does not prove there are none: a password with no label next to it cannot be recognised."}
                        </p>
                        {result.skipped > 0 && (
                            <p style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>
                                {result.skipped} file{result.skipped === 1 ? " was" : "s were"} not checked: images, installed packages, lock files, files
                                over 2 MB, and anything past the limit ({MAX_REPO_FILES} for a repository, {MAX_FILES} from your computer).
                            </p>
                        )}
                        {result.partial && (
                            <p style={{ ...mono, color: colors.amber, margin: "8px 0 0" }}>GitHub returned only part of this repository&apos;s file list, so some files were not considered.</p>
                        )}
                    </div>

                    {result.findings.some((f) => f.severity !== "low") && (
                        <div style={card}>
                            <h2 style={h2}>If any of this was shared or published</h2>
                            <ol style={{ ...body, margin: 0, paddingLeft: 20 }}>
                                <li>Revoke or change the secret first. Deleting the file is not enough: copies and Git history keep it.</li>
                                <li>Check the account for activity you do not recognise.</li>
                                <li>Put the new secret somewhere outside the code, such as an environment variable or a secret manager.</li>
                            </ol>
                        </div>
                    )}

                    {groups.length > 0 && (
                        <div style={card}>
                            <h2 style={h2}>What was found, most serious first</h2>
                            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                                {groups.map((g) => (
                                    <li key={g.key} style={{ padding: "10px 12px", background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                            <span style={{
                                                fontFamily: "var(--font-accent)", fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.06em",
                                                textTransform: "uppercase", color: tone(SEVERITY_TONE[g.severity]),
                                                border: `1px solid ${tone(SEVERITY_TONE[g.severity])}55`, borderRadius: 999, padding: "2px 8px",
                                            }}>{g.severity}</span>
                                            <span style={{ ...body, fontWeight: 700 }}>{g.name}</span>
                                            {g.places.length > 1 && <span style={mono}>{g.places.length} places</span>}
                                        </div>
                                        <p style={{ ...body, margin: "6px 0 0", fontSize: "0.8rem" }}>
                                            <strong>Fix:</strong> {g.revoke.text}{" "}
                                            {g.revoke.url && (
                                                <a href={g.revoke.url} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>
                                                    Open {new URL(g.revoke.url).hostname}
                                                </a>
                                            )}
                                        </p>
                                        <ul style={{ ...mono, listStyle: "none", margin: "8px 0 0", padding: 0 }}>
                                            {g.places.slice(0, SHOWN_PLACES).map(place)}
                                        </ul>
                                        {g.places.length > SHOWN_PLACES && (
                                            <details style={{ marginTop: 4 }} open={analyst}>
                                                <summary style={{ ...mono, cursor: "pointer" }}>Show more places</summary>
                                                <ul style={{ ...mono, listStyle: "none", margin: 0, padding: 0 }}>
                                                    {g.places.slice(SHOWN_PLACES, MAX_PLACES).map(place)}
                                                    {g.places.length > MAX_PLACES && <li>and {g.places.length - MAX_PLACES} more</li>}
                                                </ul>
                                            </details>
                                        )}
                                        {g.note && <div style={{ ...mono, marginTop: 6 }}>Note: {g.note}</div>}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {result.safe && (
                        <div style={card}>
                            <h2 style={h2}>Your text with the secrets removed</h2>
                            <pre tabIndex={0} aria-label="Text with secrets removed" style={{ ...field, margin: 0, maxHeight: 260, overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                                {result.safe.slice(0, 20000)}
                            </pre>
                            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
                                <button type="button" onClick={copySafe} style={secondary}>Copy safe version</button>
                                <span role="status" style={mono}>{copied || "Only what was found above is removed."}</span>
                            </div>
                        </div>
                    )}

                    <p style={{ ...mono, margin: 0 }}>
                        Sentinel does not test whether a secret still works. Git history and private repositories are not checked.
                        On labelled public code it found about two in three real credentials, so treat a clean result as a good sign, not proof.
                    </p>
                </section>
            )}
        </motion.div>
    );
}
