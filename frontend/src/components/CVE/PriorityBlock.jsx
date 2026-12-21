// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — PriorityBlock
// Why a CVE got its priority: each reason with its source and date, plus the
// KEV action, EPSS score and CISA SSVC assessment behind it.
// ─────────────────────────────────────────────────────────────────────────────

import { useTheme } from "../../hooks/useTheme";
import { pctFloor, tierStyle } from "../../utils/cvePriority";

export function TierBadge({ tier }) {
    const { colors } = useTheme();
    const t = tierStyle(tier);
    const color = colors[t.color] ?? colors.textMuted;
    return (
        <span style={{
            fontFamily: "var(--font-accent)", fontSize: "0.6rem", fontWeight: 700, color,
            background: colors[t.soft] ?? colors.bgSurface, border: `1px solid ${color}40`,
            padding: "1px 8px", borderRadius: 4, letterSpacing: "0.06em", textTransform: "uppercase",
        }}>
            {t.label}
        </span>
    );
}

export default function PriorityBlock({ priority }) {
    const { colors } = useTheme();
    if (!priority) return null;
    const label = { fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: colors.textMuted };
    const value = { fontFamily: "var(--font-body)", fontSize: "0.78rem", color: colors.text };

    return (
        <section aria-label="Priority" style={{
            padding: "12px 14px", background: colors.bgSurface, border: `1px solid ${colors.border}`,
            borderRadius: 10, marginBottom: 14, display: "flex", flexDirection: "column", gap: 10,
        }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <TierBadge tier={priority.tier} />
                <span style={label}>Why this priority</span>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                {priority.reasons.map((r, i) => (
                    <li key={i} style={value}>
                        {r.text}
                        {r.source && (
                            <span style={{ ...label, marginLeft: 6 }}>
                                — {r.source}{r.date ? `, ${r.date}` : ""}
                            </span>
                        )}
                    </li>
                ))}
            </ul>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                {priority.kev && (
                    <div>
                        <div style={label}>CISA KEV</div>
                        <div style={value}>Added {priority.kev.date_added}{priority.kev.due_date ? ` · federal due date ${priority.kev.due_date}` : ""}</div>
                        {priority.kev.required_action && <div style={{ ...label, marginTop: 2 }}>{priority.kev.required_action}</div>}
                    </div>
                )}
                <div>
                    <div style={label}>EPSS (30-day exploitation probability)</div>
                    <div style={value}>
                        {priority.epss
                            ? `${pctFloor(priority.epss.score)} · percentile ${pctFloor(priority.epss.percentile)} · ${priority.epss.date}`
                            : "Not scored by EPSS"}
                    </div>
                </div>
                {priority.ssvc && (
                    <div>
                        <div style={label}>CISA SSVC ({priority.ssvc.assessed_at})</div>
                        <div style={value}>
                            Exploitation {priority.ssvc.exploitation ?? "—"} · automatable {priority.ssvc.automatable ?? "—"} · impact {priority.ssvc.technical_impact ?? "—"}
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}
