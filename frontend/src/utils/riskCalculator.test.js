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

    // Shapes copied from backend main.py (/fullscan), core/analyzer.py
    // (full_analysis) and engines/osint.py (run_osint).
    const osintReport = (overrides = {}) => ({
        risk_score: 0,
        overall_verdict: "SAFE",
        virustotal: { malicious: 0 },
        safe_browsing: { is_dangerous: false, threats: [] },
        typosquatting: { is_typosquatting: false },
        domain_age: { age_days: -1 },
        ip_geolocation: { is_proxy: false, is_hosting: false },
        ...overrides,
    });

    const fullscan = (osintResults, llmVerdict = "SAFE") => ({
        master_verdict: "DANGEROUS",
        llm_analysis: {
            auto_extracted: { urls: ["http://paypa1-verify.example"] },
            pre_analysis: {
                urgency: { urgency_score: 60, is_high_urgency: true },
                impersonation: { impersonated_brands: ["paypal"], impersonation_detected: true },
            },
            ai_analysis: { verdict: llmVerdict, confidence: 85 },
            summary: { verdict: llmVerdict, confidence: 85 },
        },
        osint_results: osintResults,
        summary: { verdict: "DANGEROUS", confidence: 85 },
    });

    it("counts OSINT risk from a real /fullscan response", () => {
        const score = calculateRiskScore(fullscan([osintReport({ risk_score: 90 })]));
        expect(score.components.osint).toBeGreaterThan(0);
    });

    it("scores the riskiest of several OSINT reports", () => {
        const score = calculateRiskScore(fullscan([
            osintReport({ risk_score: 10 }),
            osintReport({ risk_score: 80 }),
            osintReport({ risk_score: 30 }),
        ]));
        expect(score.components.osint).toBe(20); // 80% of 25 points
    });

    it("reads confidence, urgency, impersonation and URLs from nested fields", () => {
        const score = calculateRiskScore(fullscan([]));
        expect(score.confidence).toBe(85);
        expect(score.components.urgency).toBe(12); // 60% of 20 points
        expect(score.components.brand).toBe(20);
        expect(score.components.urls).toBe(5);
    });

    it("uses the escalated master verdict, not the raw LLM verdict", () => {
        expect(calculateRiskScore(fullscan([], "SAFE")).verdict).toBe("DANGEROUS");
    });

    it("counts a Google Safe Browsing hit", () => {
        const score = calculateRiskScore(fullscan([
            osintReport({ safe_browsing: { is_dangerous: true, threats: ["SOCIAL_ENGINEERING"] } }),
        ]));
        expect(score.components.safeBrowsing).toBe(15);
    });

    it("counts typosquatting, a young domain and proxy hosting", () => {
        const score = calculateRiskScore(fullscan([osintReport({
            typosquatting: { is_typosquatting: true, matched_brand: "paypal" },
            domain_age: { age_days: 3 },
            ip_geolocation: { is_proxy: true, is_hosting: true },
        })]));
        expect(score.components.typosquatting).toBe(15);
        expect(score.components.domainAge).toBe(10);
        expect(score.components.infrastructure).toBe(8);
    });

    it("treats an unknown domain age (-1) as unknown, not as brand new", () => {
        expect(calculateRiskScore(fullscan([osintReport()])).components.domainAge).toBe(0);
    });

    it("handles a response with no OSINT results", () => {
        expect(calculateRiskScore(fullscan([])).components.osint).toBe(0);
    });
});
