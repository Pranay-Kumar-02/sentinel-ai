// One flat view of a scan result for the result panels.
//
// The backend nests its answer: result.llm_analysis is the report, the model's
// own text sits in report.ai_analysis, and report.auto_extracted holds links
// and addresses. Panels should read this view instead of the raw response.
// Backend: core/analyzer.py full_analysis().
import { verdictConfidence } from "./analysisMode";

/** The model returns its advice as one block of text; split it into steps. */
export function splitSteps(text) {
    if (Array.isArray(text)) return text.map(String);
    return String(text ?? "")
        .split(/\n+/)
        .map((line) => line.replace(/^\s*(?:[-*•–]|\d{1,2}[.)]|step\s+\d{1,2}[:.)])\s*/i, "").replace(/\*\*/g, "").trim())
        .filter((line) => /[\p{L}\p{N}]/u.test(line));
}

export function reportView(result) {
    const report = result?.llm_analysis ?? result ?? {};
    const ai = report.ai_analysis ?? {};
    // When the AI did not answer, its fields hold an error message, not advice.
    const aiOk = report.ai_analysis ? (ai.ai_status ?? "ok") === "ok" && report.summary?.analysis_mode !== "rules_only" : false;
    const found = report.auto_extracted ?? {};
    const attackType = report.summary?.attack_type ?? report.attack_type ?? null;
    return {
        verdict: result?.master_verdict ?? result?.overall_verdict ?? report.summary?.verdict ?? report.verdict ?? "UNKNOWN",
        confidence: verdictConfidence(result),
        attackType: attackType && !/^(?:unknown|none)/i.test(attackType) ? attackType : null,
        explanation: (aiOk ? ai.explanation : null) || report.rule_assessment?.explanation || report.explanation || "",
        explainedByAi: Boolean(aiOk && ai.explanation),
        recommendations: splitSteps(aiOk ? ai.recommended_actions : report.recommendations),
        // The email reader can leave a closing quote on a link and list it twice.
        urls: [...new Set([...(found.urls ?? []), ...(result?.email_forensics?.body_urls ?? []), ...(result?.forensics?.extracted_urls ?? [])].map((u) => (typeof u === "string" ? u.replace(/['"]+$/, "") : u)))],
        emails: found.emails ?? [],
        phones: found.phone_numbers ?? [],
        techniques: report.mitre_techniques ?? [],
        rejectedTechniques: report.mitre_rejected ?? [],
        attackVersion: report.attack_version ?? null,
    };
}
