// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — FindingsPanel
// Shows the backend's evidence model (core/findings.py): each finding with its
// severity and confidence kept separate, the source and when it was checked,
// what to do, and the limits of the evidence. Also shows which sources ran.
// ─────────────────────────────────────────────────────────────────────────────

import { useTheme } from "../../hooks/useTheme";
import { useAnalystMode } from "../../hooks/useLocalStorage";
import { Badge } from "../Common/Badge";
import { formatRetrieved } from "../../utils/time";

const SEVERITY_VARIANT = { critical: "red", high: "red", medium: "amber", low: "blue", info: "muted" };
const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const STATUS_LABEL = {
    ok: "checked",
    pending: "scan pending",
    not_configured: "not configured",
    unavailable: "unavailable",
};

function safeLink(url) {
    return typeof url === "string" && url.startsWith("https://") ? url : null;
}

function FindingCard({ finding }) {
    const [analyst] = useAnalystMode();
    const { colors } = useTheme();
    const link = safeLink(finding.source_url);
    const label = { fontFamily: "var(--font-mono)", fontSize: "0.66rem", color: colors.textMuted };

    return (
        <article
            aria-label={finding.title}
            style={{
                border: `1px solid ${colors.border}`,
                borderRadius: 12,
                padding: "14px 16px",
                background: colors.bgSurface,
                display: "flex",
                flexDirection: "column",
                gap: 8,
            }}
        >
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <Badge variant={SEVERITY_VARIANT[finding.severity] ?? "muted"} size="xs">
                    Severity: {finding.severity}
                </Badge>
                <span title={finding.confidence_reason}>
                    <Badge variant="muted" size="xs">Confidence: {finding.confidence}</Badge>
                </span>
                <span style={label}>{finding.category}</span>
            </div>

            <div style={{ fontFamily: "var(--font-body)", fontWeight: 700, color: colors.text, fontSize: "0.92rem" }}>
                {finding.title}
            </div>
            <div style={{ fontFamily: "var(--font-body)", color: colors.textSub, fontSize: "0.82rem", lineHeight: 1.55 }}>
                {finding.explanation}
            </div>
            <div style={{ fontFamily: "var(--font-body)", color: colors.text, fontSize: "0.82rem", lineHeight: 1.55 }}>
                <strong>What to do:</strong> {finding.recommendation}
            </div>
            <div style={{ ...label, lineHeight: 1.5 }}>
                Why this confidence: {finding.confidence_reason}
            </div>

            <div style={{ ...label, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <span>
                    Source:{" "}
                    {link ? (
                        <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>
                            {finding.source}
                        </a>
                    ) : finding.source}
                </span>
                <span title={finding.retrieved_at}>Checked {formatRetrieved(finding.retrieved_at)}</span>
                <span>ID {finding.id}</span>
            </div>

            {(finding.limitations || finding.false_positive_notes) && (
                <details style={label} open={analyst}>
                    <summary style={{ cursor: "pointer" }}>Limits of this evidence</summary>
                    {finding.limitations && <p style={{ margin: "6px 0 0" }}>{finding.limitations}</p>}
                    {finding.false_positive_notes && <p style={{ margin: "6px 0 0" }}>False positives: {finding.false_positive_notes}</p>}
                </details>
            )}
        </article>
    );
}

export default function FindingsPanel({ findings, sources, cached }) {
    const { colors } = useTheme();
    if (!Array.isArray(findings)) return null; // older backend without the evidence model

    const sorted = [...findings].sort(
        (a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)
    );
    const list = Array.isArray(sources) ? sources : [];
    const checked = list.filter((s) => s.status === "ok").length;

    return (
        <section
            aria-label="Findings"
            style={{
                background: colors.bgCard,
                border: `1px solid ${colors.border}`,
                borderRadius: 18,
                padding: "20px 24px",
                display: "flex",
                flexDirection: "column",
                gap: 12,
            }}
        >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: "1rem", color: colors.text }}>
                    Findings ({sorted.length})
                </h3>
                {(list.length > 0 || cached) && (
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: colors.textMuted }}>
                        {list.length > 0 && `${checked} of ${list.length} sources checked`}{cached ? " · cached result" : ""}
                    </span>
                )}
            </div>

            {sorted.length === 0 ? (
                <p style={{ margin: 0, fontFamily: "var(--font-body)", fontSize: "0.85rem", color: colors.textSub }}>
                    No findings from the sources that ran.
                    {checked < list.length && " Some sources were not checked, so this is not proof the target is safe."}
                </p>
            ) : (
                sorted.map((f) => <FindingCard key={f.id} finding={f} />)
            )}

            {list.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {list.map((s) => (
                        <Badge key={s.source} variant={s.status === "ok" ? "green" : "muted"} size="xs">
                            {s.source}: {STATUS_LABEL[s.status] ?? s.status}
                        </Badge>
                    ))}
                </div>
            )}
        </section>
    );
}
