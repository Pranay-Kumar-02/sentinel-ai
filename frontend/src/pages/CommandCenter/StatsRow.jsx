// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — StatsRow (v3 — INSTRUMENT STRIP + GSAP SCROLL SCRUB)
// Structural change: four separate floating cards become ONE continuous
// horizontal instrument strip, segmented by thin dividers — reads as a
// single hardware panel, not a grid of dashboard widgets.
//
// Also introduces GSAP's ScrollTrigger with `scrub` — the power-line accent
// along the top of the strip now fills in precisely tied to scroll position
// as you pass through this section, not just a fixed-duration animation on
// viewport-enter. This is real, verifiable DOM/CSS animation (width/scaleX),
// same safe category as everything else already working — GSAP is just the
// more precise tool for scroll-linked timelines specifically.
//
// Requires: npm install gsap
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTheme } from "../../hooks/useTheme";
import Counter from "../../components/Common/Counter";
import { SectionHead } from "../../components/Common/Tooltip";
import { useBackendHealth } from "../../hooks/useBackendHealth";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { useMotionReduced } from "../../hooks/useMotionReduced";
import { LIVE_TOOLS } from "../Workspace/tools";

gsap.registerPlugin(ScrollTrigger);

// What this page can really see. Each engine reports its own status with every
// scan result, so the page does not guess it here.
function systemStatus({ backend, feedError, feedCount, checkedAt }) {
    const server = backend === null
        ? { state: "checking", label: "Checking" }
        : backend ? { state: "ok", label: "Reachable" } : { state: "down", label: "Not reachable" };
    const feed = feedError
        ? { state: "down", label: "Unavailable" }
        : feedCount > 0 ? { state: "ok", label: "Receiving data" } : { state: "checking", label: "Checking" };
    return [
        { name: "Sentinel server", detail: checkedAt ? `Checked ${checkedAt}` : "Health check", ...server },
        { name: "Threat feed", detail: "URLhaus (abuse.ch)", ...feed },
        { name: "AI analysis", detail: "Status is shown with each scan", state: "unknown", label: "Not checked here" },
        { name: "Link and file checks", detail: "Status is shown with each scan", state: "unknown", label: "Not checked here" },
    ];
}

export default function StatsRow() {
    const { colors, themes } = useTheme();
    const { alive: backendOnline, lastChecked } = useBackendHealth();
    const { feed, error: feedError } = useThreatFeed({ maxItems: 5, intervalMs: 60_000 });
    const reduced = useMotionReduced();
    const stripRef = useRef(null);
    const powerLineRef = useRef(null);

    const status = systemStatus({
        backend: backendOnline ?? null,
        feedError,
        feedCount: feed.length,
        checkedAt: lastChecked ? new Date(lastChecked).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null,
    });
    const stateColor = { ok: colors.green, down: colors.red, checking: colors.amber, unknown: colors.textMuted };

    useEffect(() => {
        if (reduced || !stripRef.current || !powerLineRef.current) return;

        const ctx = gsap.context(() => {
            gsap.fromTo(
                powerLineRef.current,
                { scaleX: 0 },
                {
                    scaleX: 1,
                    ease: "none",
                    scrollTrigger: {
                        trigger: stripRef.current,
                        start: "top 85%",
                        end: "bottom 60%",
                        scrub: 0.6,
                    },
                }
            );
        }, stripRef);

        return () => ctx.revert();
    }, [reduced]);

    return (
        <section style={{ padding: "60px 48px", position: "relative" }}>
            <div style={{ maxWidth: 1280, margin: "0 auto" }}>
                <SectionHead
                    label="System Status"
                    title="Mission Overview"
                    sub="What this browser can reach right now. Engine status comes with each scan result."
                />

                {/* Instrument strip — one continuous panel, not separate cards */}
                <div
                    ref={stripRef}
                    style={{
                        position: "relative",
                        marginTop: 36,
                        background: colors.bgCard,
                        border: `1px solid ${colors.border}`,
                        borderRadius: 16,
                        overflow: "hidden",
                    }}
                    className="instrument-strip"
                >
                    <div
                        ref={powerLineRef}
                        style={{
                            position: "absolute", top: 0, left: 0, right: 0, height: 2,
                            background: `linear-gradient(90deg, transparent, ${stateColor[status[0].state]}, transparent)`,
                            transformOrigin: "left", opacity: 0.7,
                        }}
                    />

                    <div style={{ display: "flex", flexWrap: "wrap" }}>
                        {status.map((item, i) => (
                            <div
                                key={item.name}
                                style={{
                                    flex: "1 1 220px",
                                    padding: "18px 20px",
                                    borderRight: i < status.length - 1 ? `1px solid ${colors.border}` : "none",
                                    position: "relative",
                                }}
                            >
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                                    <div style={{ position: "relative" }}>
                                        <div style={{ width: 6, height: 6, borderRadius: "50%", background: stateColor[item.state] }} />
                                        {item.state === "ok" && (
                                            <motion.div
                                                animate={{ scale: [1, 2.5], opacity: [0.5, 0] }}
                                                transition={{ duration: 1.5, repeat: Infinity, delay: i * 0.15 }}
                                                style={{ position: "absolute", inset: 0, borderRadius: "50%", background: stateColor.ok }}
                                            />
                                        )}
                                    </div>
                                    <span style={{ fontFamily: "var(--font-body)", fontSize: "0.82rem", fontWeight: 600, color: colors.text }}>
                                        {item.name}
                                    </span>
                                </div>
                                <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: colors.textMuted, marginBottom: 4 }}>
                                    {item.detail}
                                </div>
                                <div style={{
                                    fontFamily: "var(--font-mono)", fontSize: "0.6rem", fontWeight: 700,
                                    color: stateColor[item.state], letterSpacing: "0.05em",
                                }}>
                                    {item.label}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Big metrics */}
                <div style={{
                    display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 24, marginTop: 40, paddingTop: 40, borderTop: `1px solid ${colors.border}`,
                }}>
                    {[
                        { value: LIVE_TOOLS.length, label: "Workspace Tools", color: colors.accent },
                        { value: themes.length, label: "Themes Available", color: colors.purple },
                        { value: 0, prefix: "₹", label: "Cost To You", color: colors.green },
                    ].map((stat, i) => (
                        <motion.div
                            key={stat.label}
                            initial={{ opacity: 0, scale: 0.9 }}
                            whileInView={{ opacity: 1, scale: 1 }}
                            viewport={{ once: true }}
                            transition={{ delay: i * 0.1, type: "spring", stiffness: 280, damping: 22 }}
                            style={{ textAlign: "center" }}
                        >
                            <Counter value={stat.value} prefix={stat.prefix} fontSize="2.2rem" color={stat.color} />
                            <div style={{
                                fontFamily: "var(--font-mono)", fontSize: "0.7rem", color: colors.textMuted,
                                marginTop: 6, textTransform: "uppercase", letterSpacing: "0.06em",
                            }}>
                                {stat.label}
                            </div>
                        </motion.div>
                    ))}
                </div>
            </div>

            <style>{`
                @media (max-width: 640px) {
                    .instrument-strip > div { flex-direction: column; }
                    .instrument-strip > div > div { border-right: none !important; border-bottom: 1px solid ${colors.border}; }
                }
            `}</style>
        </section>
    );
}