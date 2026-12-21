import { describe, it, expect } from "vitest";
import { analysisMode, ruleFindings, verdictConfidence } from "./analysisMode";

const fullscan = (summary, extra = {}) => ({ master_verdict: summary.verdict, llm_analysis: { summary, ...extra } });

describe("analysisMode", () => {
    it("treats older responses as AI results", () => {
        expect(analysisMode({ llm_analysis: { summary: { verdict: "SAFE" } } })).toEqual({ mode: "ai", aiStatus: "ok", notice: null });
    });
    it("explains a rules-only verdict and why", () => {
        const m = analysisMode(fullscan({ verdict: "DANGEROUS", analysis_mode: "rules_only", ai_status: "not_configured" }));
        expect(m.mode).toBe("rules_only");
        expect(m.notice).toMatch(/not configured/);
        expect(m.notice).toMatch(/cannot confirm/);
        expect(analysisMode(fullscan({ analysis_mode: "rules_only", ai_status: "unavailable" })).notice).toMatch(/did not respond/);
    });
    it("reads confidence from the summary, and never invents one for rules", () => {
        expect(verdictConfidence(fullscan({ confidence: 87, analysis_mode: "ai" }))).toBe(87);
        expect(verdictConfidence(fullscan({ confidence: null, analysis_mode: "rules_only" }))).toBeNull();
        expect(verdictConfidence(null)).toBeNull();
    });
    it("returns rule findings only when present", () => {
        expect(ruleFindings(fullscan({}, { findings: [{ id: "F-1" }] }))).toHaveLength(1);
        expect(ruleFindings({ llm_analysis: {} })).toBeNull();
    });
});
