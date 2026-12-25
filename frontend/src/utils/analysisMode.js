// How a Threat Scanner result was produced: by the AI model, or by
// Sentinel's rule-based checks because the AI was not available.
// Backend: core/analyzer.py (summary.analysis_mode / summary.ai_status).

function report(result) {
    return result?.llm_analysis ?? result ?? {};
}

/** { mode: "ai" | "rules_only", aiStatus, notice } — notice is null for AI results. */
export function analysisMode(result) {
    const r = report(result);
    const summary = r.summary ?? {};
    const mode = summary.analysis_mode ?? result?.summary?.analysis_mode ?? "ai";
    const aiStatus = summary.ai_status ?? r.ai_analysis?.ai_status ?? "ok";
    if (mode !== "rules_only") return { mode: "ai", aiStatus, notice: null };
    if (aiStatus === "not_needed") return { mode, aiStatus, notice: "The AI model was not asked, because a payment code holds no message to judge. Sentinel cannot see who owns the account." };
    const why = aiStatus === "not_configured"
        ? "AI analysis is not configured on this server."
        : "The AI model did not respond.";
    return {
        mode,
        aiStatus,
        notice: `${why} This verdict comes from Sentinel's rule-based checks, which look for known scam patterns. They can flag danger but cannot confirm that something is safe.`,
    };
}

/** Rule findings for the Findings panel, or null for older responses. */
export function ruleFindings(result) {
    const f = report(result).findings;
    return Array.isArray(f) ? f : null;
}

/** Confidence percentage, or null when the verdict has no calibrated percentage. */
export function verdictConfidence(result) {
    const r = report(result);
    const c = r.summary?.confidence ?? r.ai_analysis?.confidence ?? r.confidence ?? result?.confidence;
    return typeof c === "number" && analysisMode(result).mode === "ai" ? c : null;
}
