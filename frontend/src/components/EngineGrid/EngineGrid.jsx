// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — EngineGrid
// Grid showing status of all 10 Sentinel AI analysis engines
// ─────────────────────────────────────────────────────────────────────────────

import Glyph from "../../components/Common/Glyph";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import EngineCard from "./EngineCard";
import { engineState } from "../../utils/engineStatus";

function getEngineStatus(result, engineId) {
    return engineState(result, engineId).status;
}

function getEngineValue(result, engineId) {
    return engineState(result, engineId).value;
}

const ENGINES = [
    { id: "llm", name: "LLM Reasoning", icon: "🤖" },
    { id: "urgency", name: "Urgency Detector", icon: "⚡" },
    { id: "impersonation", name: "Brand Impersonation", icon: "🎭" },
    { id: "ioc", name: "IOC Extractor", icon: "🔗" },
    { id: "mitre", name: "MITRE ATT&CK", icon: "🛡️" },
    { id: "virustotal", name: "VirusTotal", icon: "🦠" },
    { id: "safebrowsing", name: "Safe Browsing", icon: "🔒" },
    { id: "geo", name: "IP Geolocation", icon: "📍" },
    { id: "whois", name: "WHOIS Lookup", icon: "🌐" },
    { id: "typo", name: "Typosquatting", icon: "🔤" },
];

export default function EngineGrid({ result, isLoading = false }) {
    const { colors } = useTheme();

    return (
        <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{
                background: colors.bgCard,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                padding: "18px",
                overflow: "hidden",
            }}
        >
            {/* Header */}
            <div style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 14,
            }}>
                <span style={{ fontSize: "1rem" }}><Glyph e="⚙️" /></span>
                <span style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "0.88rem",
                    fontWeight: 700,
                    color: colors.text,
                }}>
                    Engine Results
                </span>
                <span style={{
                    marginLeft: "auto",
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.78rem",
                    color: colors.textMuted,
                }}>
                    {ENGINES.filter((e) => getEngineStatus(result, e.id) === "complete").length}/{ENGINES.length} complete
                </span>
            </div>

            {/* Grid */}
            <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                gap: 8,
            }}>
                {ENGINES.map((engine, i) => (
                    <EngineCard
                        key={engine.id}
                        name={engine.name}
                        icon={engine.icon}
                        status={isLoading
                            ? (i < 3 ? "running" : "pending")
                            : getEngineStatus(result, engine.id)
                        }
                        value={getEngineValue(result, engine.id)}
                        index={i}
                    />
                ))}
            </div>
        </motion.div>
    );
}