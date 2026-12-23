// Take the report away: a JSON file, the raw answer, a plain summary, or print.

import { useState } from "react";
import { copyToClipboard } from "../../utils/helpers";
import { exportFilename, formatExportData } from "../../utils/formatters";
import { normalizeVerdict } from "../../utils/riskCalculator";
import { reportView } from "../../utils/reportView";
import "./scanner.css";

export default function ExportPanel({ result, scanType = "scan" }) {
    const [copiedState, setCopiedState] = useState(null); // 'json' | 'summary' | null

    if (!result) return null;

    const view = reportView(result);
    const verdict = normalizeVerdict(view.verdict);

    // ── Export as JSON file ─────────────────────────────────────
    function handleExportJSON() {
        const data = formatExportData(result, {
            scanType,
            verdict,
            exportedAt: new Date().toISOString(),
        });
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = exportFilename(scanType, verdict, "json");
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // ── Copy raw JSON ───────────────────────────────────────────
    async function handleCopyJSON() {
        await copyToClipboard(JSON.stringify(result, null, 2));
        setCopiedState("json");
        setTimeout(() => setCopiedState(null), 2000);
    }

    // ── Copy plain-text summary ─────────────────────────────────
    async function handleCopySummary() {
        const summary = [
            `SENTINEL AI: Threat Investigation Report`,
            `Verdict: ${verdict}`,
            view.confidence !== null ? `Confidence: ${view.confidence}%` : "Based on: rule checks, not AI",
            view.attackType ? `Attack Type: ${view.attackType}` : null,
            view.techniques.length ? `ATT&CK: ${view.techniques.map((t) => `${t.id} ${t.name}`).join(", ")}` : null,
            view.explanation ? `\nAnalysis:\n${view.explanation}` : null,
            view.recommendations.length ? `\nWhat to do:\n${view.recommendations.map((r, i) => `${i + 1}. ${r}`).join("\n")}` : null,
            `\nGenerated: ${new Date().toLocaleString()}`,
        ].filter(Boolean).join("\n");

        await copyToClipboard(summary);
        setCopiedState("summary");
        setTimeout(() => setCopiedState(null), 2000);
    }

    // ── Print view ───────────────────────────────────────────────
    function handlePrint() {
        window.print();
    }

    const label = (id, words) => (copiedState === id ? "Copied" : words);
    return (
        <section className="scan-export">
            <h2>Keep this report</h2>
            <div className="scan-buttons">
                <button type="button" className="ns-btn" data-quiet="" onClick={handleExportJSON}>Download JSON</button>
                <button type="button" className="ns-btn" data-quiet="" onClick={handleCopySummary}>{label("summary", "Copy summary")}</button>
                <button type="button" className="ns-btn" data-quiet="" onClick={handleCopyJSON}>{label("json", "Copy raw data")}</button>
                <button type="button" className="ns-btn" data-quiet="" onClick={handlePrint}>Print report</button>
            </div>
            <p className="ns-quiet">For information only. Check through official channels before you act on it.</p>
        </section>
    );
}
