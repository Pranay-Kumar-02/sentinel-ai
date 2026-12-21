// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — LiveStatus
// Live threat counters, engine status, and scan rate in the top bar
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { countScansToday } from "../../utils/scanHistory";

function AnimatedCounter({ value, color }) {
    const [display, setDisplay] = useState(value);
    const prevRef = useRef(value);

    useEffect(() => {
        const from = prevRef.current;
        const to = value;
        if (from === to) return;

        const diff = to - from;
        const steps = Math.min(Math.abs(diff), 20);
        const stepSize = diff / steps;
        let current = from;
        let step = 0;

        const interval = setInterval(() => {
            step++;
            current += stepSize;
            setDisplay(Math.round(current));
            if (step >= steps) {
                setDisplay(to);
                clearInterval(interval);
            }
        }, 40);

        prevRef.current = to;
        return () => clearInterval(interval);
    }, [value]);

    return (
        <motion.span
            key={display}
            initial={{ y: -8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.2 }}
            style={{
                fontFamily: "var(--font-accent)",
                fontSize: "0.85rem",
                fontWeight: 700,
                color,
            }}
        >
            {display.toLocaleString()}
        </motion.span>
    );
}

// Every number here comes from a real source:
//   Your scans today — this browser's scan history (localStorage)
//   Feed URLs / Critical — the live URLhaus feed served by the backend
// These used to be generated with Math.random(), which contradicted the
// project's promise that every number shown is real.
function readScansToday() {
    try {
        return countScansToday(JSON.parse(localStorage.getItem("sentinel_scan_history") ?? "[]"));
    } catch {
        return 0;
    }
}

export default function LiveStatus() {
    const { colors } = useTheme();
    const { stats, isConnected, feed } = useThreatFeed({ maxItems: 100, intervalMs: 30_000 });
    const [scansToday, setScansToday] = useState(readScansToday);

    useEffect(() => {
        const refresh = () => setScansToday(readScansToday());
        const timer = setInterval(refresh, 30_000);
        window.addEventListener("storage", refresh);
        window.addEventListener("sentinel:threat-detected", refresh);
        window.addEventListener("sentinel:scan-error", refresh);
        return () => {
            clearInterval(timer);
            window.removeEventListener("storage", refresh);
            window.removeEventListener("sentinel:threat-detected", refresh);
            window.removeEventListener("sentinel:scan-error", refresh);
        };
    }, []);

    const feedReady = isConnected && feed.length > 0;
    const metrics = [
        {
            label: "Your Scans Today",
            value: scansToday,
            color: colors.accent,
            title: "Scans run in this browser today",
        },
        {
            label: "Feed URLs",
            value: feedReady ? stats.total : null,
            color: colors.amber,
            title: "Recent malicious URLs in the URLhaus feed (abuse.ch)",
        },
        {
            label: "Critical",
            value: feedReady ? stats.critical : null,
            color: colors.red,
            title: "Feed URLs rated critical",
            pulse: feedReady && stats.critical > 0,
        },
    ];

    return (
        <div style={{
            display: "flex",
            alignItems: "center",
            gap: 2,
        }}>
            {metrics.map((m, i) => (
                <div key={m.label} style={{ display: "flex", alignItems: "center" }}>
                    <div
                        title={m.value === null ? `${m.title} — feed unavailable` : m.title}
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "5px 12px",
                            borderRadius: 8,
                            background: "transparent",
                            position: "relative",
                        }}
                    >
                        {/* Pulse dot for critical */}
                        {m.pulse && (
                            <div style={{ position: "relative", flexShrink: 0 }}>
                                <div style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: "50%",
                                    background: m.color,
                                }} />
                                <motion.div
                                    animate={{ scale: [1, 2.5], opacity: [0.5, 0] }}
                                    transition={{ duration: 1.2, repeat: Infinity }}
                                    style={{
                                        position: "absolute",
                                        inset: 0,
                                        borderRadius: "50%",
                                        background: m.color,
                                    }}
                                />
                            </div>
                        )}

                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                            {m.value === null ? (
                                <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: colors.textMuted }}>—</span>
                            ) : (
                                <AnimatedCounter value={m.value} color={m.color} />
                            )}
                            <span style={{
                                fontSize: "0.58rem",
                                color: colors.textMuted,
                                fontFamily: "var(--font-mono)",
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                lineHeight: 1,
                            }}>
                                {m.label}
                            </span>
                        </div>
                    </div>

                    {/* Divider between metrics */}
                    {i < metrics.length - 1 && (
                        <div style={{
                            width: 1,
                            height: 24,
                            background: colors.border,
                            flexShrink: 0,
                        }} />
                    )}
                </div>
            ))}
        </div>
    );
}