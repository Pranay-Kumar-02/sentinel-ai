import { describe, expect, it } from "vitest";
import {
    calculateRiskScore,
    deriveRiskLevel,
    normalizeVerdict,
} from "./riskCalculator";

describe("deriveRiskLevel", () => {
    it.each([
        [90, "", "CRITICAL"],
        [10, "CRITICAL", "CRITICAL"],
        [65, "", "HIGH"],
        [10, "DANGEROUS", "HIGH"],
        [40, "", "MEDIUM"],
        [5, "SAFE", "LOW"],
        [20, "", "MEDIUM"],
    ])("score %i with verdict '%s' -> %s", (score, verdict, expected) => {
        expect(deriveRiskLevel(score, verdict)).toBe(expected);
    });
});

describe("normalizeVerdict", () => {
    it.each([
        ["clean", "SAFE"],
        [" Malicious ", "DANGEROUS"],
        ["phishing", "DANGEROUS"],
        ["warning", "SUSPICIOUS"],
        ["confirmed", "CRITICAL"],
        ["something else", "UNKNOWN"],
        [undefined, "UNKNOWN"],
    ])("%s -> %s", (input, expected) => {
        expect(normalizeVerdict(input)).toBe(expected);
    });
});

describe("calculateRiskScore", () => {
    it("returns an empty score for no result", () => {
        expect(calculateRiskScore(null)).toMatchObject({ total: 0, riskLevel: "UNKNOWN" });
    });

    it("caps the total at 100", () => {
        const score = calculateRiskScore({
            verdict: "CRITICAL",
            urgency_score: 100,
            brand_impersonation: true,
            urls: ["http://a", "http://b", "http://c"],
            osint: { risk_score: 100, is_tor: true },
        });
        expect(score.total).toBeLessThanOrEqual(100);
        expect(score.riskLevel).toBe("CRITICAL");
    });

    // Shape copied from backend main.py /fullscan and core/analyzer.py.
    const fullscanResponse = {
        master_verdict: "SAFE",
        llm_analysis: {
            auto_extracted: { urls: ["http://paypa1-verify.example"] },
            pre_analysis: { urgency: { score: 80 }, impersonation: { detected: true } },
            summary: { verdict: "SAFE", confidence: 85 },
        },
        osint_results: [
            { overall_verdict: "DANGEROUS", risk_score: 90, risk_flags: ["VirusTotal: 5 engines"] },
        ],
        summary: { verdict: "DANGEROUS", confidence: 85 },
    };

    // KNOWN BUG: calculateRiskScore expects a flat object,
    // but /fullscan nests these fields and returns osint_results as an array,
    // so the OSINT risk and the confidence are silently scored as zero.
    // `it.fails` passes while the bug exists and goes red once it is fixed:
    // switch these to `it` together with the fix.
    it.fails("counts OSINT risk from a real /fullscan response", () => {
        expect(calculateRiskScore(fullscanResponse).components.osint).toBeGreaterThan(0);
    });

    it.fails("reads confidence from a real /fullscan response", () => {
        expect(calculateRiskScore(fullscanResponse).confidence).toBe(85);
    });
});
