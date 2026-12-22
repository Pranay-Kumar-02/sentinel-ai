import { describe, it, expect } from "vitest";
import { engineState } from "./engineStatus";

const report = (aiStatus, ai = {}) => ({
    summary: { ai_status: aiStatus },
    ai_analysis: { ai_status: aiStatus, ...ai },
    pre_analysis: { urgency: { urgency_score: 40 }, impersonation: { impersonated_brands: ["sbi"] } },
    auto_extracted: { urls: ["http://x.test"], emails: [], phone_numbers: ["123"] },
});
const src = (vt, sb) => ({
    sources: [{ source: "VirusTotal", status: vt }, { source: "Google Safe Browsing", status: sb },
        { source: "Sentinel look-alike analysis", status: "ok" }],
    typosquatting: { is_typosquatting: true },
});

describe("engineState", () => {
    it("reads the real /fullscan shape (the grid used to show 0/10)", () => {
        const r = { llm_analysis: { ...report("ok", { verdict: "DANGEROUS", mitre_attack: "T9999" }), mitre_techniques: [{ id: "T1566.002" }] }, osint_results: [src("ok", "ok")] };
        expect(engineState(r, "llm")).toEqual({ status: "complete", value: "DANGEROUS" });
        expect(engineState(r, "urgency").value).toBe("40/100");
        expect(engineState(r, "impersonation").value).toBe("sbi");
        expect(engineState(r, "ioc").value).toBe("2 found");
        expect(engineState(r, "mitre").value).toBe("T1566.002");
        expect(engineState(r, "typo")).toEqual({ status: "complete", value: "Look-alike found" });
    });
    it("says not configured instead of pending", () => {
        const r = { llm_analysis: report("not_configured"), osint_results: [src("not_configured", "unavailable")] };
        expect(engineState(r, "llm")).toEqual({ status: "skipped", value: "Not configured" });
        expect(engineState(r, "mitre").value).toBe("Needs AI");
        expect(engineState(r, "virustotal")).toEqual({ status: "skipped", value: "Not configured" });
        expect(engineState(r, "safebrowsing")).toEqual({ status: "error", value: "Unavailable" });
    });
    it("marks link checks as not run when there were no links", () => {
        expect(engineState({ llm_analysis: report("ok"), osint_results: [] }, "whois").value).toBe("No links to check");
        expect(engineState(null, "llm").status).toBe("pending");
    });
});
