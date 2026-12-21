// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Dependency Risk
// Upload an SBOM, lockfile or scanner report; get known vulnerabilities
// ranked by exploitation evidence (CISA KEV, FIRST EPSS, CVSS) and the
// upgrade that fixes them. Backend: POST /deps/analyze (core/deps.py).
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { BASE_URL } from "../../utils/api";
import { TIER_ORDER, feedsLine, tierStyle } from "../../utils/cvePriority";
import { MAX_FILE_BYTES, packageLabel, safeHttpsUrl, upgradeAdvice } from "../../utils/depsReport";
import PriorityBlock, { TierBadge } from "../../components/CVE/PriorityBlock";

const EXAMPLE = JSON.stringify({
    bomFormat: "CycloneDX", specVersion: "1.5",
    components: [
        { name: "log4j-core", version: "2.14.1", purl: "pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1" },
        { name: "django", version: "3.2.0", purl: "pkg:pypi/django@3.2.0" },
        { name: "lodash", version: "4.17.15", purl: "pkg:npm/lodash@4.17.15" },
    ],
}, null, 2);

const FORMATS = "CycloneDX or SPDX SBOM (JSON), requirements.txt, package-lock.json, Trivy or Grype JSON report";

export default function DependencyRisk() {
    const { colors } = useTheme();
    const fileRef = useRef(null);
    const [content, setContent] = useState("");
    const [filename, setFilename] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [open, setOpen] = useState(null);

    function pickFile(e) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        if (file.size > MAX_FILE_BYTES) {
            setError("That file is larger than 5 MB. Upload a smaller SBOM or report.");
            return;
        }
        setError(null);
        file.text().then((text) => { setContent(text); setFilename(file.name); });
    }

    async function submit(e) {
        e.preventDefault();
        if (!content.trim() || loading) return;
        setLoading(true);
        setError(null);
        setResult(null);
        setOpen(null);
        try {
            const res = await fetch(`${BASE_URL}/deps/analyze`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content, filename }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.detail ?? `Request failed (HTTP ${res.status})`);
            setResult(data);
        } catch (err) {
            setError(err.message || "Request failed. Is the backend running?");
        } finally {
            setLoading(false);
        }
    }

    const card = { background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "18px 20px" };
    const mono = { fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: colors.textMuted };
    const body = { fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.text };

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{ padding: "88px 32px 60px", maxWidth: 1000, margin: "0 auto", minHeight: "100vh" }}
        >
            <header style={{ marginBottom: 28, textAlign: "center" }}>
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 14px",
                    background: colors.orangeSoft, border: `1px solid ${colors.orange}30`, borderRadius: 999, marginBottom: 16,
                }}>
                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: colors.orange }}>
                        Vulnerability Intelligence
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Dependency Risk
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 560, margin: "0 auto", lineHeight: 1.6 }}>
                    Upload your project&apos;s dependency list or scanner report. See which known vulnerabilities are being exploited,
                    and the upgrade that fixes them.
                </p>
            </header>

            <form onSubmit={submit} style={{ ...card, marginBottom: 24 }}>
                <label htmlFor="deps-input" style={{ ...mono, display: "block", marginBottom: 6 }}>
                    Paste a file, or upload one. Supported: {FORMATS}.
                </label>
                <textarea
                    id="deps-input"
                    value={content}
                    onChange={(e) => { setContent(e.target.value); setFilename(""); }}
                    rows={8}
                    spellCheck={false}
                    placeholder={"django==3.2.0\nrequests==2.19.0"}
                    style={{
                        width: "100%", boxSizing: "border-box", resize: "vertical", background: colors.bgSurface, color: colors.text,
                        border: `1px solid ${colors.border}`, borderRadius: 8, padding: 10, fontFamily: "var(--font-mono)", fontSize: "0.78rem",
                    }}
                />
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
                    <button type="submit" disabled={loading || !content.trim()} style={{
                        padding: "8px 16px", borderRadius: 8, border: `1px solid ${colors.accent}`, background: colors.accentSoft,
                        color: colors.accent, fontFamily: "var(--font-body)", fontWeight: 600,
                        cursor: loading || !content.trim() ? "not-allowed" : "pointer", opacity: loading || !content.trim() ? 0.6 : 1,
                    }}>
                        {loading ? "Checking…" : "Check dependencies"}
                    </button>
                    <button type="button" onClick={() => fileRef.current?.click()} style={{
                        padding: "8px 14px", borderRadius: 8, border: `1px solid ${colors.border}`, background: "transparent",
                        color: colors.text, fontFamily: "var(--font-body)", cursor: "pointer",
                    }}>
                        Upload file
                    </button>
                    <input ref={fileRef} type="file" accept=".json,.txt,.cdx,.spdx" onChange={pickFile} style={{ display: "none" }} />
                    <button type="button" onClick={() => { setContent(EXAMPLE); setFilename("example.cdx.json"); }} style={{
                        padding: "8px 14px", borderRadius: 8, border: "none", background: "transparent",
                        color: colors.textSub, fontFamily: "var(--font-body)", cursor: "pointer", textDecoration: "underline",
                    }}>
                        Load an example
                    </button>
                    {filename && <span style={mono}>{filename}</span>}
                </div>
                <p style={{ ...mono, margin: "10px 0 0" }}>
                    The file is sent to Sentinel&apos;s server, and package names and versions are looked up in OSV.dev. Nothing is stored.
                </p>
            </form>

            {loading && <p role="status" style={{ ...mono, textAlign: "center" }}>Looking up advisories for each package; large files can take 30 seconds…</p>}
            {error && <p role="alert" style={{ ...body, color: colors.red }}>{error}</p>}

            {result && (
                <section aria-label="Results" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div style={card}>
                        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "baseline" }}>
                            <span style={{ ...body, fontWeight: 700 }}>
                                {result.vulnerabilities} known vulnerabilit{result.vulnerabilities === 1 ? "y" : "ies"} in {result.vulnerable_packages} of {result.packages_checked} packages
                            </span>
                            {TIER_ORDER.filter((t) => result.tiers[t] > 0).map((t) => (
                                <span key={t} style={{ display: "inline-flex", gap: 6, alignItems: "center", ...mono }}>
                                    <TierBadge tier={t} /> {result.tiers[t]}
                                </span>
                            ))}
                        </div>
                        <div style={{ ...mono, marginTop: 8 }}>
                            {result.format} · {result.source} · {feedsLine(result.feeds)}
                        </div>
                        {result.notes.map((n) => <div key={n} style={{ ...mono, marginTop: 4, color: colors.amber }}>{n}</div>)}
                        <div style={{ ...mono, marginTop: 4 }}>{result.limitations}</div>
                    </div>

                    {result.actions.length === 0 ? (
                        <div style={{ ...card, ...body }}>
                            No known vulnerabilities were found for these package versions. That covers published advisories only;
                            it is not proof the code is secure.
                        </div>
                    ) : (
                        <>
                            <div style={card}>
                                <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text }}>Fix first</h2>
                                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                                    {result.actions.map((a) => (
                                        <li key={packageLabel(a.package)} style={{
                                            display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px",
                                            background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8,
                                        }}>
                                            <TierBadge tier={a.tier} />
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ ...body, fontFamily: "var(--font-mono)", fontWeight: 700, wordBreak: "break-all" }}>{packageLabel(a.package)}</div>
                                                <div style={{ ...body, fontSize: "0.8rem", color: colors.textSub, marginTop: 2 }}>{upgradeAdvice(a)}</div>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </div>

                            <div style={card}>
                                <h2 style={{ margin: "0 0 12px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text }}>
                                    All vulnerabilities, most urgent first
                                </h2>
                                <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                                    {result.items.map((v) => {
                                        const key = `${packageLabel(v.package)}|${v.id}`;
                                        const link = safeHttpsUrl(v.url);
                                        const sev = v.cvss.score != null ? `${v.cvss.severity} ${v.cvss.score}` : v.cvss.severity;
                                        return (
                                            <li key={key}>
                                                <button
                                                    type="button"
                                                    aria-expanded={open === key}
                                                    onClick={() => setOpen(open === key ? null : key)}
                                                    style={{
                                                        width: "100%", display: "grid", gridTemplateColumns: "auto auto 1fr", gap: 10, alignItems: "center",
                                                        textAlign: "left", background: colors.bgSurface, border: `1px solid ${colors.border}`,
                                                        borderRadius: 8, padding: "8px 12px", cursor: "pointer", color: colors.text,
                                                    }}
                                                >
                                                    <TierBadge tier={v.priority.tier} />
                                                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", fontWeight: 700 }}>{v.cve ?? v.id}</span>
                                                    <span style={{ ...mono, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                                        {v.package.name} · {sev ?? "severity unknown"} · {v.summary}
                                                    </span>
                                                </button>
                                                {open === key && (
                                                    <div style={{ padding: "10px 4px 4px" }}>
                                                        <PriorityBlock priority={v.priority} />
                                                        <div style={{ ...body, fontSize: "0.8rem" }}>
                                                            {v.summary && <p style={{ margin: "0 0 6px" }}>{v.summary}</p>}
                                                            <p style={{ margin: "0 0 6px" }}>
                                                                Installed {packageLabel(v.package)}.{" "}
                                                                {v.fixed_versions.length ? `Fixed in ${v.fixed_versions.join(", ")}.` : "No fixed version is published."}
                                                            </p>
                                                            {v.cvss.version && <p style={{ ...mono, margin: "0 0 6px" }}>CVSS {v.cvss.version}{v.cvss.score == null ? " (score not computed for v4 vectors)" : ""}</p>}
                                                            {v.aliases.length > 0 && <p style={{ ...mono, margin: "0 0 6px" }}>Also known as {v.aliases.join(", ")}</p>}
                                                            {link && (
                                                                <a href={link} target="_blank" rel="noopener noreferrer" style={{ ...mono, color: colors.accent }}>
                                                                    Advisory for {v.id}
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ol>
                            </div>
                        </>
                    )}
                </section>
            )}
            {!result && !loading && (
                <p style={{ ...mono, textAlign: "center" }}>
                    Ranking uses CISA&apos;s Known Exploited Vulnerabilities, FIRST EPSS and CVSS — the same tiers as CVE Pulse
                    ({TIER_ORDER.map((t) => tierStyle(t).label).join(" → ")}).
                </p>
            )}
        </motion.div>
    );
}
