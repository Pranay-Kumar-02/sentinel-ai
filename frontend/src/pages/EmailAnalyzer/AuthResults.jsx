// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — AuthResults
// SPF / DKIM / DMARC validation display. The core trust signal for email forensics.
// ─────────────────────────────────────────────────────────────────────────────

import { motion } from "framer-motion";
import { authKind, summarizeAuth } from "../../utils/emailAuth";
import { useTheme } from "../../hooks/useTheme";

const AUTH_INFO = {
    spf: {
        name: "SPF",
        full: "Sender Policy Framework",
        desc: "Verifies the sending server is authorized to send mail for this domain.",
    },
    dkim: {
        name: "DKIM",
        full: "DomainKeys Identified Mail",
        desc: "Cryptographic signature proving the email wasn't altered in transit.",
    },
    dmarc: {
        name: "DMARC",
        full: "Domain-based Message Authentication",
        desc: "Policy telling receivers what to do when SPF/DKIM checks fail.",
    },
};

function statusConfig(status, colors) {
    const s = String(status ?? "").toUpperCase().replace("_", " ");
    switch (authKind(status)) {
        case "pass": return { label: "PASS", icon: "✓", color: colors.green, bg: colors.greenSoft };
        case "fail": return { label: "FAIL", icon: "✕", color: colors.red, bg: colors.redSoft };
        case "weak": return { label: s || "WEAK", icon: "!", color: colors.amber, bg: colors.amberSoft };
        case "error": return { label: "ERROR", icon: "!", color: colors.amber, bg: colors.amberSoft };
        default: return { label: "NOT CHECKED", icon: "?", color: colors.textMuted, bg: colors.bgSurface };
    }
}

function AuthCard({ type, status, detail, source, index, colors }) {
    const info = AUTH_INFO[type];
    const cfg = statusConfig(status, colors);

    return (
        <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: index * 0.1, type: "spring", stiffness: 280, damping: 22 }}
            style={{
                background: colors.bgSurface,
                border: `1px solid ${cfg.color}30`,
                borderRadius: 14,
                padding: 18,
                position: "relative",
                overflow: "hidden",
            }}
        >
            {/* Top glow line */}
            <div style={{
                position: "absolute",
                top: 0, left: 0, right: 0,
                height: 2,
                background: `linear-gradient(90deg, transparent, ${cfg.color}, transparent)`,
                opacity: 0.7,
            }} />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "1rem",
                    fontWeight: 800,
                    color: colors.text,
                    letterSpacing: "0.02em",
                }}>
                    {info.name}
                </span>

                <motion.div
                    animate={cfg.label === "FAIL" ? {
                        boxShadow: [
                            `0 0 0 0 ${cfg.bg}`,
                            `0 0 0 6px ${cfg.bg}`,
                            `0 0 0 0 ${cfg.bg}`,
                        ],
                    } : {}}
                    transition={{ duration: 1.5, repeat: Infinity }}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        background: cfg.bg,
                        border: `1px solid ${cfg.color}40`,
                        borderRadius: 999,
                    }}
                >
                    <span style={{ fontSize: "0.7rem", color: cfg.color, fontWeight: 700 }}>{cfg.icon}</span>
                    <span style={{
                        fontSize: "0.65rem",
                        fontFamily: "var(--font-accent)",
                        fontWeight: 700,
                        color: cfg.color,
                        letterSpacing: "0.06em",
                    }}>
                        {cfg.label}
                    </span>
                </motion.div>
            </div>

            <div style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.68rem",
                color: colors.textMuted,
                marginBottom: 8,
            }}>
                {info.full}
            </div>

            <div style={{
                fontFamily: "var(--font-body)",
                fontSize: "0.76rem",
                color: colors.textSub,
                lineHeight: 1.5,
            }}>
                {info.desc}
            </div>

            {detail && (
                <div style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: `1px solid ${colors.border}`,
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.7rem",
                    color: cfg.color,
                    wordBreak: "break-all",
                }}>
                    {detail}
                    {source && (
                        <div style={{ marginTop: 6, color: colors.textMuted }}>Source: {source}</div>
                    )}
                </div>
            )}
        </motion.div>
    );
}

export default function AuthResults({ auth = {} }) {
    const { colors } = useTheme();

    const results = [
        { type: "spf", status: auth.spf?.status ?? auth.spf, detail: auth.spf?.detail ?? auth.spf_record, source: auth.spf?.source },
        { type: "dkim", status: auth.dkim?.status ?? auth.dkim, detail: auth.dkim?.detail ?? auth.dkim_record, source: auth.dkim?.source },
        { type: "dmarc", status: auth.dmarc?.status ?? auth.dmarc, detail: auth.dmarc?.detail ?? auth.dmarc_policy, source: auth.dmarc?.source },
    ];
    const summary = summarizeAuth(results.map((r) => r.status));
    const tone = { green: colors.green, red: colors.red, amber: colors.amber, muted: colors.textMuted }[summary.tone];
    const toneBg = { green: colors.greenSoft, red: colors.redSoft, amber: colors.amberSoft, muted: colors.bgSurface }[summary.tone];


    return (
        <div>
            {/* Overall trust score */}
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 16,
                    padding: "12px 16px",
                    background: toneBg,
                    border: `1px solid ${tone}30`,
                    borderRadius: 10,
                }}
            >
                <span style={{
                    fontFamily: "var(--font-body)",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    color: tone,
                }}>
                    {summary.text}
                </span>
                <span style={{
                    fontFamily: "var(--font-accent)",
                    fontSize: "1.1rem",
                    fontWeight: 800,
                    color: tone,
                }}>
                    {summary.pass}/3
                </span>
            </motion.div>

            {/* Cards */}
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
            }}>
                {results.map((r, i) => (
                    <AuthCard key={r.type} {...r} index={i} colors={colors} />
                ))}
            </div>
        </div>
    );
}