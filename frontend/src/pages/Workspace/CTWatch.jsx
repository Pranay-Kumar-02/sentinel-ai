// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Certificate Transparency look-alike watch
// Certificates whose names contain your brand, grouped by site, with passive
// ownership triage. Backend: GET /ct/watch (core/ctwatch.py).
// The watchlist lives in this browser (localStorage); nothing is stored server-side.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { BASE_URL } from "../../utils/api";
import { STATUS_META, defang, loadWatchlist, newSites, recordCheck, saveWatchlist } from "../../utils/ctWatch";
import { safeHttpsUrl } from "../../utils/depsReport";

function formatDate(iso) {
    try {
        return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    } catch {
        return iso;
    }
}

export default function CTWatch() {
    const { colors } = useTheme();
    const [target, setTarget] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);
    const [fresh, setFresh] = useState(new Set());
    const [previous, setPrevious] = useState(null);
    const [watchlist, setWatchlist] = useState(() => loadWatchlist());
    const [showOwned, setShowOwned] = useState(false);

    async function check(value) {
        const t = (value ?? target).trim();
        if (!t || loading) return;
        setTarget(t);
        setLoading(true);
        setError(null);
        setResult(null);
        setShowOwned(false);
        try {
            const res = await fetch(`${BASE_URL}/ct/watch?target=${encodeURIComponent(t)}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.detail ?? `Request failed (HTTP ${res.status})`);
            const key = data.official_domain ?? data.brand;
            const prior = watchlist.find((w) => w.target === key);
            setPrevious(prior ?? null);
            setFresh(newSites(data.items, prior?.seen));
            setResult(data);
            // Only a completed search updates the watchlist, so a partial one can't hide sites later.
            if (data.completeness !== "incomplete" && data.items.length > 0) {
                const next = recordCheck(watchlist, data);
                setWatchlist(next);
                saveWatchlist(next);
            }
        } catch (err) {
            setError(err.message || "Request failed. Is the backend running?");
        } finally {
            setLoading(false);
        }
    }

    function removeWatch(t) {
        const next = watchlist.filter((w) => w.target !== t);
        setWatchlist(next);
        saveWatchlist(next);
    }

    const card = { background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 14, padding: "18px 20px" };
    const mono = { fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: colors.textMuted };
    const body = { fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.text };
    const tone = (t) => ({ red: colors.red, green: colors.green, muted: colors.textMuted }[t]);

    const incomplete = result?.completeness === "incomplete";
    const review = result?.items.filter((i) => i.status === "investigate" || i.status === "inactive") ?? [];
    const owned = result?.items.filter((i) => i.status === "owned" || i.status === "official") ?? [];

    function badge(status) {
        const m = STATUS_META[status];
        return (
            <span title={m.help} style={{
                fontFamily: "var(--font-accent)", fontSize: "0.62rem", fontWeight: 700, letterSpacing: "0.06em",
                textTransform: "uppercase", color: tone(m.tone), border: `1px solid ${tone(m.tone)}55`,
                borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap",
            }}>{m.label}</span>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{ padding: "88px 32px 60px", maxWidth: 1000, margin: "0 auto", minHeight: "100vh" }}
        >
            <header style={{ marginBottom: 28, textAlign: "center" }}>
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 14px",
                    background: colors.amberSoft ?? colors.accentSoft, border: `1px solid ${colors.amber}30`, borderRadius: 999, marginBottom: 16,
                }}>
                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: colors.amber }}>
                        Brand Protection
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Certificate Watch
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 580, margin: "0 auto", lineHeight: 1.6 }}>
                    Every trusted HTTPS certificate is published in Certificate Transparency logs. Find certificates issued
                    for names containing your brand, and see which ones are not yours.
                </p>
            </header>

            <form onSubmit={(e) => { e.preventDefault(); check(); }} style={{ ...card, marginBottom: 20 }}>
                <label htmlFor="ct-target" style={{ ...mono, display: "block", marginBottom: 6 }}>
                    Your domain (recommended, e.g. paypal.com) or brand name
                </label>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <input
                        id="ct-target"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                        placeholder="paypal.com"
                        autoComplete="off"
                        spellCheck={false}
                        style={{
                            flex: "1 1 260px", background: colors.bgSurface, color: colors.text, border: `1px solid ${colors.border}`,
                            borderRadius: 8, padding: "9px 12px", fontFamily: "var(--font-mono)", fontSize: "0.85rem",
                        }}
                    />
                    <button type="submit" disabled={loading || !target.trim()} style={{
                        padding: "9px 18px", borderRadius: 8, border: `1px solid ${colors.accent}`, background: colors.accentSoft,
                        color: colors.accent, fontFamily: "var(--font-body)", fontWeight: 600,
                        cursor: loading || !target.trim() ? "not-allowed" : "pointer", opacity: loading || !target.trim() ? 0.6 : 1,
                    }}>
                        {loading ? "Searching…" : "Check certificates"}
                    </button>
                </div>
                <p style={{ ...mono, margin: "10px 0 0" }}>
                    Passive only: public CT data from crt.sh, plus DNS and registry (RDAP) lookups. Sentinel never connects to the sites it finds.
                </p>
            </form>

            {watchlist.length > 0 && (
                <div style={{ ...card, marginBottom: 20, padding: "12px 16px" }}>
                    <div style={{ ...mono, marginBottom: 8 }}>Your watchlist (saved in this browser)</div>
                    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {watchlist.map((w) => (
                            <li key={w.target} style={{ display: "flex", alignItems: "center", border: `1px solid ${colors.border}`, borderRadius: 8, background: colors.bgSurface }}>
                                <button type="button" onClick={() => check(w.target)} disabled={loading}
                                    title={`Last checked ${formatDate(w.lastChecked)}`}
                                    style={{ background: "none", border: "none", color: colors.text, padding: "6px 10px", cursor: loading ? "not-allowed" : "pointer", fontFamily: "var(--font-mono)", fontSize: "0.78rem" }}>
                                    {w.target} <span style={{ color: w.investigate ? colors.red : colors.textMuted }}>· {w.investigate} to review</span>
                                </button>
                                <button type="button" onClick={() => removeWatch(w.target)} aria-label={`Remove ${w.target} from watchlist`}
                                    style={{ background: "none", border: "none", borderLeft: `1px solid ${colors.border}`, color: colors.textMuted, padding: "6px 8px", cursor: "pointer" }}>
                                    ×
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {loading && (
                <p role="status" style={{ ...mono, textAlign: "center" }}>
                    Searching Certificate Transparency through crt.sh. It is slow and often overloaded, so this can take up to a minute…
                </p>
            )}
            {error && <p role="alert" style={{ ...body, color: colors.red }}>{error}</p>}

            {result && (
                <section aria-label="Results" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    <div style={card}>
                        {incomplete ? (
                            <div style={{ ...body, fontWeight: 700, color: colors.amber }}>Search incomplete: no results to show</div>
                        ) : (
                        <div style={{ ...body, fontWeight: 700 }}>
                            {result.sites} site{result.sites === 1 ? "" : "s"} with “{result.brand}” in a certificate name
                            · <span style={{ color: result.counts.investigate ? colors.red : colors.green }}>{result.counts.investigate} to investigate</span>
                            {" "}· {result.counts.owned + result.counts.official} likely yours · {result.counts.inactive} inactive
                        </div>
                        )}
                        <div style={{ ...mono, marginTop: 6 }}>
                            {result.certificates_found.toLocaleString()} unexpired certificates · newest certificate in this data:{" "}
                            <strong style={{ color: colors.textSub }}>{result.newest_certificate ?? "none"}</strong> · {result.source}
                        </div>
                        <div role={result.completeness === "incomplete" ? "alert" : undefined} style={{
                            ...body, fontSize: "0.8rem", marginTop: 10, padding: "8px 10px", borderRadius: 8,
                            border: `1px solid ${result.completeness === "complete" ? colors.border : colors.amber}`,
                            color: result.completeness === "complete" ? colors.textSub : colors.amber,
                        }}>
                            {result.completeness_note}
                        </div>
                        {previous && (
                            <div style={{ ...mono, marginTop: 8 }}>
                                {fresh.size > 0 ? `${fresh.size} new site${fresh.size === 1 ? "" : "s"} to investigate` : "No new sites to investigate"} since your last check on {formatDate(previous.lastChecked)}.
                            </div>
                        )}
                    </div>

                    {!incomplete && <div style={card}>
                        <h2 style={{ margin: "0 0 4px", fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text }}>To review</h2>
                        <p style={{ ...mono, margin: "0 0 12px" }}>No ownership evidence found, highest-risk first. This is not proof a site is malicious.</p>
                        {review.length === 0 ? (
                            <p style={{ ...body, margin: 0 }}>Nothing to review in this data.</p>
                        ) : (
                            <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                                {review.map((i) => {
                                    const link = safeHttpsUrl(i.crtsh_url);
                                    return (
                                        <li key={i.site} style={{ padding: "10px 12px", background: colors.bgSurface, border: `1px solid ${colors.border}`, borderRadius: 8 }}>
                                            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                                {badge(i.status)}
                                                {fresh.has(i.site) && <span style={{ ...mono, color: colors.amber, fontWeight: 700 }}>NEW</span>}
                                                <span style={{ ...body, fontFamily: "var(--font-mono)", fontWeight: 700, wordBreak: "break-all" }}>{defang(i.site)}</span>
                                                <span style={mono}>
                                                    {i.certificates} cert{i.certificates === 1 ? "" : "s"} · {i.first_seen}{i.last_seen !== i.first_seen ? ` – ${i.last_seen}` : ""} · {i.issuers[0]}
                                                </span>
                                            </div>
                                            {(i.signals.length > 0 || i.evidence.length > 0) && (
                                                <ul style={{ margin: "6px 0 0", paddingLeft: 18, ...body, fontSize: "0.78rem", color: colors.textSub }}>
                                                    {[...i.signals, ...i.evidence].map((s) => <li key={s}>{s}</li>)}
                                                </ul>
                                            )}
                                            <div style={{ ...mono, marginTop: 6, wordBreak: "break-all" }}>
                                                Names: {i.names.map(defang).join(", ")}{i.name_count > i.names.length ? ` (+${i.name_count - i.names.length} more)` : ""}
                                                {link && <> · <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>Certificates on crt.sh</a></>}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </div>}

                    {owned.length > 0 && (
                        <div style={card}>
                            <button type="button" aria-expanded={showOwned} onClick={() => setShowOwned(!showOwned)} style={{
                                background: "none", border: "none", padding: 0, cursor: "pointer", color: colors.text,
                                fontFamily: "var(--font-display)", fontSize: "1rem", fontWeight: 700,
                            }}>
                                {showOwned ? "▾" : "▸"} Likely yours ({owned.length})
                            </button>
                            {showOwned && (
                                <ul style={{ listStyle: "none", margin: "12px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>
                                    {owned.map((i) => (
                                        <li key={i.site} style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                                            {badge(i.status)}
                                            <span style={{ ...body, fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}>{defang(i.site)}</span>
                                            <span style={mono}>{i.evidence.join("; ")}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}

                    <ul style={{ ...mono, margin: 0, paddingLeft: 18 }}>
                        {result.limitations.map((l) => <li key={l}>{l}</li>)}
                    </ul>
                </section>
            )}
        </motion.div>
    );
}
