// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — About (Page)
// Platform story, mission, technology, and founder credit.
// ─────────────────────────────────────────────────────────────────────────────

import Glyph from "../../components/Common/Glyph";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { useCursor, CURSOR_STATES } from "../../context/CursorContext";
import { SectionHead } from "../../components/Common/Tooltip";
import Counter from "../../components/Common/Counter";
import { LIVE_TOOLS } from "../Workspace/tools";

const TECH_STACK = [
    { category: "Frontend", items: ["React", "Vite", "Framer Motion", "GSAP"] },
    { category: "Backend", items: ["FastAPI", "Python 3.12", "Uvicorn", "httpx"] },
    { category: "AI / LLM", items: ["OpenRouter API", "Free open-weight models", "Prompt Engineering"] },
    { category: "OSINT", items: ["VirusTotal", "WHOIS/RDAP", "Safe Browsing", "ip-api.com"] },
];

const PRINCIPLES = [
    { icon: "💳", title: "Free To Use", desc: "No account and no payment. The source code is on GitHub." },
    { icon: "🧠", title: "Explainable AI", desc: "Each verdict lists its evidence, its sources and what could not be checked." },
    { icon: "📍", title: "India-Specific", desc: "Built to understand UPI scams, TRAI fraud, and local threats." },
    { icon: "🌍", title: "For Everyone", desc: "No setup, no expertise required. Plain English results." },
];

export default function About({ onNavigate }) {
    const { colors, gradients } = useTheme();
    const { setCursor, resetCursor } = useCursor();

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4 }}
            style={{
                padding: "28px var(--pad) 80px",
                maxWidth: 1120,
                minHeight: "100vh",
            }}
        >
            {/* Hero */}
            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ textAlign: "left", marginBottom: 56 }}
            >
                <h1 style={{
                    fontFamily: "var(--font-display)",
                    
                    color: colors.text,
                    margin: "0 0 14px",
                }}>
                    Security checks <span style={{
                        display: "inline-block",
                        background: "var(--gradient-accent)",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        backgroundClip: "text",
                        color: "transparent",
                    }}>for everyone.</span>
                </h1>

                <p style={{
                    fontFamily: "var(--font-body)",
                    fontSize: "1rem",
                    color: colors.textSub,
                    maxWidth: 560,
                    margin: 0,
                    lineHeight: 1.7,
                }}>
                    Sentinel AI checks suspicious messages, links, files, emails and domains, and shows the
                    evidence behind every result. It is free, and built for individuals, students and small
                    businesses.
                </p>
            </motion.div>

            {/* Stats strip */}
            <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                    gap: 24,
                    padding: "28px",
                    background: colors.bgCard,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 10,
                    marginBottom: 56,
                }}
            >
                {[
                    { value: LIVE_TOOLS.length, label: "Workspace Tools" },
                    { value: 0, prefix: "₹", label: "Cost" },
                ].map((s) => (
                    <div key={s.label} style={{ textAlign: "center" }}>
                        <Counter value={s.value} prefix={s.prefix} fontSize="1.8rem" color={colors.accent} />
                        <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: colors.textMuted, marginTop: 6, }}>
                            {s.label}
                        </div>
                    </div>
                ))}
            </motion.div>

            {/* Principles */}
            <SectionHead label="Philosophy" title="Why Sentinel AI Exists" />
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 16,
                marginTop: 28,
                marginBottom: 56,
            }}>
                {PRINCIPLES.map((p, i) => (
                    <motion.div
                        key={p.title}
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.08 }}
                        style={{
                            background: colors.bgCard,
                            border: `1px solid ${colors.border}`,
                            borderRadius: 10,
                            padding: 20,
                        }}
                    >
                        <div style={{ fontSize: "1.6rem", marginBottom: 10 }}><Glyph e={p.icon} /></div>
                        <div style={{ fontFamily: "var(--font-display)", fontSize: "0.92rem", fontWeight: 700, color: colors.text, marginBottom: 6 }}>
                            {p.title}
                        </div>
                        <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8rem", color: colors.textSub, lineHeight: 1.6 }}>
                            {p.desc}
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Tech stack */}
            <SectionHead label="Under The Hood" title="Technology Stack" />
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: 16,
                marginTop: 28,
                marginBottom: 56,
            }}>
                {TECH_STACK.map((cat, i) => (
                    <motion.div
                        key={cat.category}
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: i * 0.08 }}
                        style={{
                            background: colors.bgSurface,
                            border: `1px solid ${colors.border}`,
                            borderRadius: 10,
                            padding: 16,
                        }}
                    >
                        <div style={{
                            fontFamily: "var(--font-accent)",
                            fontSize: "0.78rem",
                            color: colors.accent,
                            marginBottom: 10,
                        }}>
                            {cat.category}
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {cat.items.map((item) => (
                                <div key={item} style={{
                                    fontFamily: "var(--font-mono)",
                                    fontSize: "0.78rem",
                                    color: colors.textSub,
                                }}>
                                    {item}
                                </div>
                            ))}
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Founder credit */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                style={{
                    textAlign: "center",
                    padding: "32px",
                    background: colors.bgCard,
                    border: `1px solid ${colors.border}`,
                    borderRadius: 10,
                }}
            >
                <div style={{
                    width: 56, height: 56, borderRadius: "50%",
                    background: gradients.primary,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "1.4rem", margin: "0 auto 14px",
                    color: colors.onAccent, fontFamily: "var(--font-accent)", fontWeight: 700,
                }}>
                    PV
                </div>
                <div style={{ fontFamily: "var(--font-display)", fontSize: "1rem", fontWeight: 700, color: colors.text, marginBottom: 4 }}>
                    Pranay Kumar Vonamala
                </div>
                <div style={{ fontFamily: "var(--font-body)", fontSize: "0.8rem", color: colors.textMuted, marginBottom: 16 }}>
                    B.Tech CSE — VIT Vellore · Creator & Architect
                </div>
                <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                    {["GitHub", "Email"].map((link) => (
                        <motion.span
                            key={link}
                            onMouseEnter={() => setCursor(CURSOR_STATES.INTERACTIVE, link.toUpperCase())}
                            onMouseLeave={resetCursor}
                            whileHover={{ scale: 1.05 }}
                            style={{
                                padding: "6px 16px",
                                background: colors.accentSoft,
                                border: `1px solid ${colors.borderHover}`,
                                borderRadius: 4,
                                fontSize: "0.78rem",
                                color: colors.accent,
                                fontFamily: "var(--font-body)",
                                cursor: "pointer",
                            }}
                        >
                            {link}
                        </motion.span>
                    ))}
                </div>
            </motion.div>

            {/* CTA */}
            <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                style={{ textAlign: "center", marginTop: 40 }}
            >
                <motion.button
                    onClick={() => onNavigate?.("/scanner")}
                    onMouseEnter={() => setCursor(CURSOR_STATES.INTERACTIVE, "ENTER")}
                    onMouseLeave={resetCursor}
                    whileHover={{ scale: 1.03, y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    style={{
                        padding: "14px 36px",
                        background: gradients.primary,
                        border: "none",
                        borderRadius: 10,
                        color: colors.onAccent,
                        fontFamily: "var(--font-accent)",
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        cursor: "pointer",
                        boxShadow: `0 8px 32px ${colors.accentGlow}`,
                    }}
                >
                    Start Investigating →
                </motion.button>
            </motion.div>
        </motion.div>
    );
}