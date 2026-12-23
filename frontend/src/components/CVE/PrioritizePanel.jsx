// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — PrioritizePanel
// Paste scanner output (or any text): every CVE ID in it is ranked by
// exploitation evidence (CISA KEV, FIRST EPSS) via POST /cve/prioritize.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { useTheme } from "../../hooks/useTheme";
import { BASE_URL } from "../../utils/api";
import { TIER_ORDER, feedsLine, tierStyle } from "../../utils/cvePriority";
import PriorityBlock, { TierBadge } from "./PriorityBlock";

export default function PrioritizePanel() {
    const { colors } = useTheme();
    const [text, setText] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [open, setOpen] = useState(null);

    async function submit(e) {
        e.preventDefault();
        if (!text.trim() || loading) return;
        setLoading(true);
        setError(null);
        setResult(null);
        try {
            const res = await fetch(`${BASE_URL}/cve/prioritize`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text }),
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

    const mono = { fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: colors.textMuted };

    return (
        <section aria-labelledby="prioritize-title" style={{
            background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 10,
            padding: "18px 20px", marginBottom: 24,
        }}>
            <h2 id="prioritize-title" style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text }}>
                Prioritise a CVE list
            </h2>
            <p style={{ margin: "0 0 12px", fontFamily: "var(--font-body)", fontSize: "0.8rem", color: colors.textSub }}>
                Paste scanner output, an advisory or a ticket. Every CVE ID in it is ranked by evidence of real-world exploitation, not only CVSS.
            </p>
            <form onSubmit={submit}>
                <label htmlFor="cve-list" style={{ ...mono, display: "block", marginBottom: 6 }}>Text containing CVE IDs</label>
                <textarea
                    id="cve-list"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={5}
                    placeholder={"openssl 1.1.1k  CVE-2022-0778\nlibwebp  CVE-2023-4863"}
                    style={{
                        width: "100%", boxSizing: "border-box", resize: "vertical",
                        background: colors.bgSurface, color: colors.text, border: `1px solid ${colors.border}`,
                        borderRadius: 8, padding: 10, fontFamily: "var(--font-mono)", fontSize: "0.78rem",
                    }}
                />
                <button type="submit" disabled={loading || !text.trim()} style={{
                    marginTop: 10, padding: "8px 16px", borderRadius: 8, border: `1px solid ${colors.accent}`,
                    background: colors.accentSoft, color: colors.accent, fontFamily: "var(--font-body)", fontWeight: 600,
                    cursor: loading || !text.trim() ? "not-allowed" : "pointer", opacity: loading || !text.trim() ? 0.6 : 1,
                }}>
                    {loading ? "Ranking…" : "Rank CVEs"}
                </button>
            </form>

            {error && <p role="alert" style={{ color: colors.red, fontFamily: "var(--font-body)", fontSize: "0.8rem" }}>{error}</p>}

            {result && (
                <div style={{ marginTop: 16 }}>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
                        <span style={{ fontFamily: "var(--font-body)", fontSize: "0.82rem", color: colors.text, fontWeight: 600 }}>
                            {result.count} CVE{result.count === 1 ? "" : "s"}
                        </span>
                        {TIER_ORDER.filter((t) => result.tiers[t] > 0).map((t) => (
                            <span key={t} style={mono}>{result.tiers[t]} {tierStyle(t).label.toLowerCase()}</span>
                        ))}
                    </div>
                    <div style={{ ...mono, marginBottom: 10 }}>{feedsLine(result.feeds)}. {result.limitations}</div>
                    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                        {result.items.map((item) => (
                            <li key={item.id}>
                                <button
                                    type="button"
                                    aria-expanded={open === item.id}
                                    onClick={() => setOpen(open === item.id ? null : item.id)}
                                    style={{
                                        width: "100%", display: "flex", gap: 10, alignItems: "center", textAlign: "left",
                                        background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8,
                                        padding: "8px 12px", cursor: "pointer", color: colors.text,
                                    }}
                                >
                                    <TierBadge tier={item.priority.tier} />
                                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem", fontWeight: 700 }}>{item.id}</span>
                                    <span style={{ ...mono, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {item.priority.reasons[0]?.text}
                                    </span>
                                </button>
                                {open === item.id && (
                                    <div style={{ marginTop: 6 }}>
                                        <PriorityBlock priority={item.priority} />
                                        <a href={`https://nvd.nist.gov/vuln/detail/${item.id}`} target="_blank" rel="noopener noreferrer"
                                            style={{ ...mono, color: colors.accent }}>
                                            NVD record for {item.id}
                                        </a>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ol>
                </div>
            )}
        </section>
    );
}
