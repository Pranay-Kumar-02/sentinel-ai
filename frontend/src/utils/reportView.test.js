import { describe, expect, it } from "vitest";
import { reportView, splitSteps } from "./reportView";

// Shape copied from backend core/analyzer.py and main.py /fullscan.
const fullscan = (over = {}, ai = {}) => ({
    master_verdict: "DANGEROUS",
    llm_analysis: {
        auto_extracted: { urls: ["http://a.test"], emails: ["b@c.test"], phone_numbers: ["+911234567890"] },
        ai_analysis: { ai_status: "ok", explanation: "A fake bank page.", recommended_actions: "1. Do not click\n- **Call** your bank\n\n---", ...ai },
        rule_assessment: { explanation: "Rules matched." },
        mitre_techniques: [{ id: "T1566.002", name: "Spearphishing Link", tactics: ["Initial Access"], url: "https://attack.mitre.org/techniques/T1566/002/" }],
        mitre_rejected: ["T9999"],
        attack_version: "20.1",
        summary: { verdict: "SUSPICIOUS", confidence: 88, attack_type: "Phishing", analysis_mode: "ai", ai_status: "ok" },
        ...over,
    },
});

describe("reportView", () => {
    it("reads the nested backend response", () => {
        const v = reportView(fullscan());
        expect(v).toMatchObject({
            verdict: "DANGEROUS", confidence: 88, attackType: "Phishing", explanation: "A fake bank page.", explainedByAi: true,
            recommendations: ["Do not click", "Call your bank"], urls: ["http://a.test"], emails: ["b@c.test"], phones: ["+911234567890"],
            rejectedTechniques: ["T9999"], attackVersion: "20.1",
        });
        expect(v.techniques[0].id).toBe("T1566.002");
    });
    it("never presents an AI error message as analysis or advice", () => {
        const v = reportView(fullscan(
            { mitre_techniques: [], summary: { verdict: "SUSPICIOUS", confidence: null, attack_type: "Unknown", analysis_mode: "rules_only", ai_status: "unavailable" } },
            { ai_status: "unavailable", explanation: "Provider failed", recommended_actions: "Try again" },
        ));
        expect(v).toMatchObject({ explanation: "Rules matched.", explainedByAi: false, recommendations: [], confidence: null, attackType: null });
    });
    it("copes with no report, such as a file with nothing to analyse", () => {
        expect(reportView({ master_verdict: "UNKNOWN", llm_analysis: null })).toMatchObject({ verdict: "UNKNOWN", explanation: "", recommendations: [], techniques: [], urls: [] });
        expect(reportView(null).verdict).toBe("UNKNOWN");
    });
});

it("splitSteps keeps ordinary numbers at the start of a sentence", () => {
    expect(splitSteps("Step 1: Block it\n2) Report to 1930\n24 hours is the limit")).toEqual(["Block it", "Report to 1930", "24 hours is the limit"]);
});
