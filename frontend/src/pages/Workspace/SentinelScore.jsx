// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Sentinel Score (Page)
// Your digital security score calculated from REAL local data only.
// Every point is traceable to a specific action. Zero approximations.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { useCursor, CURSOR_STATES } from "../../context/CursorContext";
import { MIN_SCANS_FOR_SCORE, calculateScore, readScoreData } from "../../utils/scoreEngine";

// ── Score gauge ────────────────────────────────────────────────────────────────
function ScoreGauge({ score, grade, colors }) {
    const gradeColor = colors[grade.color] ?? colors.accent;
    const radius = 80;
    const cx = 100;
    const cy = 100;
    const circ = 2 * Math.PI * radius;
    const arc = circ * 0.75;
    const fill = (score / 100) * arc;

    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <div style={{ position: "relative", width: 200, height: 200 }}>
                <svg width={200} height={200} style={{ transform: "rotate(135deg)" }}>
                    {/* Track */}
                    <circle cx={cx} cy={cy} r={radius} fill="none"
                        stroke={colors.bgSurface} strokeWidth={14}
                        strokeDasharray={`${arc} ${circ - arc}`}
                        strokeLinecap="round"
                    />
                    {/* Fill */}
                    <motion.circle
                        cx={cx} cy={cy} r={radius} fill="none"
                        stroke={gradeColor} strokeWidth={14}
                        strokeLinecap="round"
                        strokeDasharray={`${arc} ${circ - arc}`}
                        initial={{ strokeDashoffset: arc }}
                        animate={{ strokeDashoffset: arc - fill }}
                        transition={{ duration: 1.8, ease: [0.34, 1.56, 0.64, 1], delay: 0.3 }}
                        style={{ filter: `drop-shadow(0 0 8px ${gradeColor})` }}
                    />
                </svg>

                {/* Center content */}
                <div style={{
                    position: "absolute", inset: 0,
                    display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center",
                }}>
                    <motion.div
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.6, type: "spring", stiffness: 300, damping: 20 }}
                        style={{
                            fontFamily: "var(--font-accent)", fontSize: "2.8rem",
                            fontWeight: 900, color: gradeColor, lineHeight: 1,
                        }}
                    >
                        {score}
                    </motion.div>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: colors.textMuted }}>
                        / 100
                    </div>
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.8 }}
                        style={{
                            fontFamily: "var(--font-accent)", fontSize: "1.2rem",
                            fontWeight: 800, color: gradeColor, marginTop: 4,
                        }}
                    >
                        {grade.label}
                    </motion.div>
                </div>
            </div>

            <div style={{ textAlign: "center" }}>
                <div style={{
                    fontFamily: "var(--font-body)", fontSize: "0.88rem",
                    fontWeight: 600, color: gradeColor, marginBottom: 4,
                }}>
                    {grade.desc}
                </div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: colors.textMuted }}>
                    Sentinel Security Score
                </div>
            </div>
        </div>
    );
}

// ── Shown until there are enough scans to base a score on ─────────────────────
function NotEnoughActivity({ scans, colors, onNavigate }) {
    const left = MIN_SCANS_FOR_SCORE - scans;
    return (
        <div style={{ padding: "12px 0" }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "1.15rem", fontWeight: 700, color: colors.text, margin: "0 0 10px" }}>
                Not enough activity yet
            </h2>
            <p style={{ fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.textSub, lineHeight: 1.6, margin: "0 0 16px" }}>
                {scans} of {MIN_SCANS_FOR_SCORE} scans done. Run {left} more and your score appears here.
            </p>
            <button
                onClick={() => onNavigate?.("/scanner")}
                style={{
                    padding: "10px 20px", background: colors.accentSoft, border: `1px solid ${colors.borderHover}`,
                    borderRadius: 8, cursor: "pointer", color: colors.accent,
                    fontFamily: "var(--font-body)", fontSize: "0.85rem", fontWeight: 600,
                }}
            >
                Run a scan
            </button>
        </div>
    );
}

function HowItWorks({ colors }) {
    const rows = [
        ["Goes up", "Recent scans, clean results, and using the CVE, look-alike domain and QR checks."],
        ["Goes down", "Critical, dangerous or suspicious results, and long gaps without a scan."],
        ["Not measured", "Your devices, accounts and network. The score only knows what was scanned here."],
    ];
    return (
        <section style={{ background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 16, padding: 20 }}>
            <h2 style={{ fontFamily: "var(--font-display)", fontSize: "0.92rem", fontWeight: 700, color: colors.text, margin: "0 0 14px" }}>
                How the score works
            </h2>
            <dl style={{ margin: 0, display: "grid", gap: 12 }}>
                {rows.map(([term, text]) => (
                    <div key={term}>
                        <dt style={{ fontFamily: "var(--font-body)", fontSize: "0.82rem", fontWeight: 600, color: colors.text }}>{term}</dt>
                        <dd style={{ margin: "2px 0 0", fontFamily: "var(--font-body)", fontSize: "0.82rem", color: colors.textSub, lineHeight: 1.6 }}>{text}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function SentinelScore({ onNavigate }) {
    const { colors } = useTheme();
    const { setCursor, resetCursor } = useCursor();
    const [result, setResult] = useState(() => calculateScore(readScoreData()));

    function refresh() {
        setResult(calculateScore(readScoreData()));
    }

    const gradeColor = colors[result.grade?.color] ?? colors.accent;
    const gradeSoft = colors[`${result.grade?.color}Soft`] ?? colors.accentSoft;

    const positives = result.factors.filter(f => f.type === "positive");
    const negatives = result.factors.filter(f => f.type === "negative");

    const recommendations = negatives.map(({ label, action }) => ({ issue: label, action }));

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{ padding: "88px 32px 60px", maxWidth: 1000, margin: "0 auto", minHeight: "100vh" }}
        >
            {/* Header */}
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} style={{ marginBottom: 40, textAlign: "center" }}>
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "4px 14px", background: colors.purpleSoft,
                    border: `1px solid ${colors.purple}30`, borderRadius: 999, marginBottom: 16,
                }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: colors.purple, display: "inline-block" }} />
                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.68rem", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: colors.purple }}>
                        Security Intelligence
                    </span>
                </div>
                <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(1.8rem, 3vw, 2.6rem)", fontWeight: 900, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px" }}>
                    Sentinel Score
                </h1>
                <p style={{ fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub, maxWidth: 500, margin: "0 auto", lineHeight: 1.6 }}>
                    A score based only on <strong style={{ color: colors.text }}>the scans and checks run in this browser</strong>. Every point is listed below.
                </p>
            </motion.div>

            {/* Main grid */}
            <div style={{
                display: "grid", gridTemplateColumns: "360px 1fr",
                gap: 24, alignItems: "start",
            }} className="score-grid">

                {/* Left — gauge */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {/* Score card */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        style={{
                            background: colors.bgCard,
                            border: `1px solid ${gradeColor}30`,
                            borderRadius: 20, padding: "28px 24px",
                            textAlign: "center",
                            boxShadow: `0 0 60px ${gradeSoft}`,
                        }}
                    >
                        {result.ready ? (
                            <ScoreGauge score={result.score} grade={result.grade} colors={colors} />
                        ) : (
                            <NotEnoughActivity scans={result.stats.totalScans} colors={colors} onNavigate={onNavigate} />
                        )}

                        {/* Refresh */}
                        <motion.button
                            onClick={refresh}
                            onMouseEnter={() => setCursor(CURSOR_STATES.INTERACTIVE, "REFRESH")}
                            onMouseLeave={resetCursor}
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.96 }}
                            style={{
                                marginTop: 20, padding: "8px 20px",
                                background: colors.bgSurface,
                                border: `1px solid ${colors.border}`,
                                borderRadius: 8, cursor: "pointer",
                                fontFamily: "var(--font-mono)", fontSize: "0.72rem",
                                color: colors.textSub,
                            }}
                        >
                            ↻ Recalculate
                        </motion.button>
                    </motion.div>

                    {/* Stats */}
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.2 }}
                        style={{
                            background: colors.bgCard, border: `1px solid ${colors.border}`,
                            borderRadius: 16, padding: "18px",
                        }}
                    >
                        <div style={{ fontFamily: "var(--font-accent)", fontSize: "0.65rem", color: colors.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 14 }}>
                            Activity Stats
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            {[
                                { label: "Total Scans", value: result.stats.totalScans, color: colors.accent },
                                { label: "Critical Found", value: result.stats.criticalFound, color: colors.red },
                                { label: "Dangerous Found", value: result.stats.dangerousFound, color: colors.orange },
                                { label: "Suspicious Found", value: result.stats.suspiciousFound, color: colors.amber },
                                { label: "Clean Scans", value: result.stats.safeFound, color: colors.green },
                                { label: "Days Since Last Scan", value: result.stats.daysSinceScan ?? "—", color: colors.textSub },
                            ].map(s => (
                                <div key={s.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontFamily: "var(--font-body)", fontSize: "0.78rem", color: colors.textSub }}>{s.label}</span>
                                    <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.88rem", fontWeight: 700, color: s.color }}>{s.value}</span>
                                </div>
                            ))}
                        </div>
                    </motion.div>
                </div>

                {/* Right — factors + recommendations */}
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {/* Score breakdown */}
                    {result.ready && <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.15 }}
                        style={{ background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 16, padding: "20px" }}
                    >
                        <div style={{ fontFamily: "var(--font-display)", fontSize: "0.92rem", fontWeight: 700, color: colors.text, marginBottom: 16 }}>
                            Score Breakdown
                        </div>

                        {/* Base score */}
                        <div style={{
                            display: "flex", alignItems: "center", gap: 12,
                            padding: "10px 12px", background: colors.bgSurface,
                            border: `1px solid ${colors.border}`, borderRadius: 8,
                            marginBottom: 10,
                        }}>
                            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: colors.textMuted, flex: 1 }}>Base Score</span>
                            <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.88rem", fontWeight: 700, color: colors.accent }}>100</span>
                        </div>

                        {/* Positive factors */}
                        {positives.length > 0 && (
                            <div style={{ marginBottom: 10 }}>
                                <div style={{ fontFamily: "var(--font-accent)", fontSize: "0.6rem", color: colors.green, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                                    ▲ Bonuses
                                </div>
                                {positives.map((f, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: -8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: 0.2 + i * 0.05 }}
                                        style={{
                                            display: "flex", alignItems: "center", gap: 10,
                                            padding: "8px 12px", marginBottom: 4,
                                            background: colors.greenSoft,
                                            border: `1px solid ${colors.green}20`,
                                            borderRadius: 7,
                                        }}
                                    >
                                        <span style={{ fontSize: "0.75rem" }}>✓</span>
                                        <span style={{ fontFamily: "var(--font-body)", fontSize: "0.76rem", color: colors.textSub, flex: 1 }}>{f.label}</span>
                                        {f.points !== 0 && (
                                            <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.78rem", fontWeight: 700, color: colors.green }}>
                                                +{f.points}
                                            </span>
                                        )}
                                    </motion.div>
                                ))}
                            </div>
                        )}

                        {/* Negative factors */}
                        {negatives.length > 0 && (
                            <div>
                                <div style={{ fontFamily: "var(--font-accent)", fontSize: "0.6rem", color: colors.red, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 6 }}>
                                    ▼ Deductions
                                </div>
                                {negatives.map((f, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: -8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: 0.3 + i * 0.05 }}
                                        style={{
                                            display: "flex", alignItems: "center", gap: 10,
                                            padding: "8px 12px", marginBottom: 4,
                                            background: colors.redSoft,
                                            border: `1px solid ${colors.red}20`,
                                            borderRadius: 7,
                                        }}
                                    >
                                        <span style={{ fontSize: "0.75rem" }}>✕</span>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontFamily: "var(--font-body)", fontSize: "0.76rem", color: colors.textSub }}>{f.label}</div>
                                            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.64rem", color: colors.textMuted }}>{f.desc}</div>
                                        </div>
                                        <span style={{ fontFamily: "var(--font-accent)", fontSize: "0.78rem", fontWeight: 700, color: colors.red }}>
                                            {f.points}
                                        </span>
                                    </motion.div>
                                ))}
                            </div>
                        )}

                        {/* Final score */}
                        <div style={{
                            display: "flex", alignItems: "center", justifyContent: "space-between",
                            marginTop: 12, paddingTop: 12,
                            borderTop: `2px solid ${gradeColor}30`,
                        }}>
                            <span style={{ fontFamily: "var(--font-display)", fontSize: "0.88rem", fontWeight: 700, color: colors.text }}>
                                Final Score
                            </span>
                            <span style={{ fontFamily: "var(--font-accent)", fontSize: "1.4rem", fontWeight: 900, color: gradeColor }}>
                                {result.score}/100
                            </span>
                        </div>
                    </motion.div>}
                    {!result.ready && <HowItWorks colors={colors} />}

                    {/* Recommendations */}
                    {recommendations.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.3 }}
                            style={{ background: colors.bgCard, border: `1px solid ${colors.border}`, borderRadius: 16, padding: "20px" }}
                        >
                            <div style={{ fontFamily: "var(--font-display)", fontSize: "0.92rem", fontWeight: 700, color: colors.text, marginBottom: 16 }}>
                                🎯 How to Improve Your Score
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                {recommendations.map(({ issue, action }, i) => (
                                    <motion.div
                                        key={i}
                                        initial={{ opacity: 0, x: -8 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        transition={{ delay: 0.35 + i * 0.06 }}
                                        style={{
                                            display: "flex", gap: 12,
                                            padding: "12px 14px",
                                            background: colors.bgSurface,
                                            border: `1px solid ${colors.border}`,
                                            borderRadius: 10,
                                        }}
                                    >
                                        <span style={{
                                            fontFamily: "var(--font-accent)", fontSize: "0.65rem",
                                            color: colors.accent, background: colors.accentSoft,
                                            padding: "2px 7px", borderRadius: 4, fontWeight: 700,
                                            flexShrink: 0, marginTop: 1, height: "fit-content",
                                        }}>
                                            {String(i + 1).padStart(2, "0")}
                                        </span>
                                        <div>
                                            <div style={{ fontFamily: "var(--font-body)", fontSize: "0.76rem", fontWeight: 600, color: colors.red, marginBottom: 3 }}>
                                                {issue}
                                            </div>
                                            <div style={{ fontFamily: "var(--font-body)", fontSize: "0.78rem", color: colors.textSub, lineHeight: 1.5 }}>
                                                {action}
                                            </div>
                                        </div>
                                    </motion.div>
                                ))}
                            </div>
                        </motion.div>
                    )}

                    {/* Perfect score message */}
                    {result.score >= 90 && negatives.length === 0 && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            style={{
                                padding: "24px", textAlign: "center",
                                background: colors.greenSoft,
                                border: `1px solid ${colors.green}30`,
                                borderRadius: 16,
                            }}
                        >
                            <div style={{ fontSize: "2rem", marginBottom: 8 }}>🏆</div>
                            <div style={{ fontFamily: "var(--font-display)", fontSize: "1rem", fontWeight: 700, color: colors.green }}>
                                Outstanding Security Posture
                            </div>
                            <div style={{ fontFamily: "var(--font-body)", fontSize: "0.82rem", color: colors.textSub, marginTop: 6 }}>
                                Keep up your scanning habits to maintain this score.
                            </div>
                        </motion.div>
                    )}
                </div>
            </div>

            <style>{`
                @media (max-width: 768px) { .score-grid { grid-template-columns: 1fr !important; } }
            `}</style>
        </motion.div>
    );
}