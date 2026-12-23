// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — ModuleCards (v3 — ASYMMETRIC BENTO GRID)
// Genuine structural change this time, not just refined logic on the same
// grid: Scanner and Live Intelligence (your two flagship modules) now span
// double-width as featured tiles, everything else sits in standard tiles.
// This is the exact "bento grid" pattern used by Linear, Vercel, and Raycast
// for feature showcases — pure CSS Grid, no new dependency needed for this
// one, fully verifiable, zero rendering risk.
// ─────────────────────────────────────────────────────────────────────────────

import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import ModuleCard from "./ModuleCard";
import { readScoreData } from "../../utils/scoreEngine";
import { timeAgo } from "../../utils/helpers";

const MODULES = [
    {
        id: "scanner", icon: "🔍", name: "Threat Scanner",
        description: "AI-powered analysis of messages, URLs, emails, and suspicious content. Full LLM reasoning with MITRE ATT&CK mapping.",
        status: "active", color: null,
        stats: [{ value: "AI", label: "And rules" }, { value: "MITRE", label: "Mapped" }],
        activity: "last-scan", path: "/scanner", size: "large",
    },
    {
        id: "forensics", icon: "🔬", name: "Forensics Lab",
        description: "Upload screenshots, QR codes, PDFs, and documents for visual intelligence extraction and deep content analysis.",
        status: "active", color: "#14b8a6",
        stats: [{ value: "4", label: "File Types" }, { value: "OCR", label: "Powered" }],
        activity: "Images, QR codes, PDF and DOCX", path: "/forensics", size: "standard",
    },
    {
        id: "osint", icon: "🌐", name: "OSINT Recon",
        description: "Deep domain intelligence: VirusTotal, WHOIS, IP geolocation, Safe Browsing, and look-alike spelling detection.",
        status: "active", color: "#3b82f6",
        stats: [{ value: "5", label: "Checks/URL" }, { value: "Free", label: "APIs" }],
        activity: "Each source shows its own status", path: "/osint", size: "standard",
    },
    {
        id: "intelligence", icon: "📡", name: "Live Intelligence",
        description: "Malicious URLs recently reported to URLhaus (abuse.ch), with threat types, countries and severity.",
        status: "active", color: "#ec4899",
        stats: [{ value: "5 min", label: "Refresh" }, { value: "URLhaus", label: "Source" }],
        activity: "Threat map and live list", path: "/intelligence", size: "large",
    },
    {
        id: "email", icon: "📧", name: "Email Analyzer",
        description: "Raw email header forensics: SPF, DKIM, DMARC validation, hop chain tracing, BEC detection, display-name spoofing.",
        status: "active", color: "#8b5cf6",
        stats: [{ value: "SPF", label: "DKIM DMARC" }, { value: "BEC", label: "Detection" }],
        activity: "Paste headers or a full email", path: "/email", size: "standard",
    },
    {
        id: "copilot", icon: "🤖", name: "AI Copilot",
        description: "Persistent AI assistant that explains threats in plain language, guides investigations, and answers security questions.",
        status: "active", color: "#7c3aed",
        stats: [{ value: "LLM", label: "Powered" }, { value: "Free", label: "Models" }],
        activity: "Opens beside any page", path: null, size: "standard",
    },
    {
        id: "learn", icon: "🎓", name: "Security Training",
        description: "Short lessons on phishing, scam calls, QR codes, breaches and passwords, each at four levels.",
        status: "active", color: "#f59e0b",
        stats: [{ value: "4", label: "Levels" }], activity: null, path: "/learn", size: "standard",
    },
    {
        id: "community", icon: "🌍", name: "Community Intel",
        description: "Planned: a shared threat database that people can choose to contribute to. Nothing is shared today.",
        status: "soon", color: "#00ff88",
        stats: null, activity: null, path: null, size: "standard",
    },
];

function lastScanText() {
    const { history } = readScoreData();
    const newest = history
        .filter((h) => Number.isFinite(new Date(h.timestamp).getTime()))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0];
    return newest ? `Last scan: ${timeAgo(newest.timestamp)}` : "No scans in this browser yet";
}

export default function ModuleCards({ onNavigate, onOpenCopilot }) {
    const { colors } = useTheme();

    function handleClick(module) {
        if (module.id === "copilot") { onOpenCopilot?.(); return; }
        if (module.path) onNavigate?.(module.path);
    }

    return (
        <div style={{ position: "relative", containerType: "inline-size", containerName: "modules" }}>
            <div style={{
                position: "absolute", inset: "-20px -20px auto -20px", height: 200,
                backgroundImage: `linear-gradient(${colors.border} 1px, transparent 1px), linear-gradient(90deg, ${colors.border} 1px, transparent 1px)`,
                backgroundSize: "48px 48px", opacity: 0.15,
                maskImage: "linear-gradient(to bottom, black, transparent)",
                WebkitMaskImage: "linear-gradient(to bottom, black, transparent)",
                pointerEvents: "none", zIndex: 0,
            }} />

            <motion.div
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5 }}
                style={{ marginBottom: 28, position: "relative", zIndex: 1 }}
            >
                <div style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "4px 12px", background: colors.accentSoft,
                    border: `1px solid ${colors.borderHover}`, borderRadius: 999,
                    fontSize: "0.68rem", fontFamily: "var(--font-accent)", fontWeight: 600,
                    letterSpacing: "0.1em", textTransform: "uppercase", color: colors.accent, marginBottom: 14,
                }}>
                    <span style={{ width: 5, height: 5, borderRadius: "50%", background: colors.accent, display: "inline-block" }} />
                    Intelligence Platform
                </div>
                <h2 style={{
                    fontFamily: "var(--font-display)", fontSize: "clamp(1.6rem, 3vw, 2.2rem)",
                    fontWeight: 800, letterSpacing: "-0.02em", color: colors.text, margin: "0 0 10px",
                }}>
                    Your Cyber Arsenal
                </h2>
                <p style={{
                    fontFamily: "var(--font-body)", fontSize: "0.95rem", color: colors.textSub,
                    margin: 0, maxWidth: 500, lineHeight: 1.6,
                }}>
                    Pick the tool that fits what you have: a message, a link, a file, an email or a domain.
                </p>
            </motion.div>

            {/* Bento grid — large tiles (Scanner, Live Intelligence) span double-width */}
            <div
                className="bento-grid"
                style={{
                    display: "grid",
                    gridAutoRows: "auto",
                    gridAutoFlow: "dense",
                    gap: 18,
                    position: "relative",
                    zIndex: 1,
                }}
            >
                {MODULES.map((module, i) => (
                    <div
                        key={module.id}
                        className={module.size === "large" ? "bento-large" : "bento-standard"}
                    >
                        <ModuleCard {...module} activity={module.activity === "last-scan" ? lastScanText() : module.activity} index={i} onClick={() => handleClick(module)} />
                    </div>
                ))}
            </div>

            <style>{`
                .bento-grid {
                    grid-template-columns: repeat(4, 1fr);
                }
                .bento-large {
                    grid-column: span 2;
                }
                .bento-standard {
                    grid-column: span 1;
                }
                @container modules (max-width: 900px) and (min-width: 521px) {
                    .bento-grid { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
                    .bento-large { grid-column: span 2 !important; }
                    .bento-standard { grid-column: span 1 !important; }
                }
                @container modules (max-width: 520px) {
                    .bento-grid { grid-template-columns: minmax(0, 1fr) !important; }
                    .bento-large, .bento-standard { grid-column: span 1 !important; }
                }
            `}</style>
        </div>
    );
}