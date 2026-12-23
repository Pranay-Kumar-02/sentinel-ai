import { nextSteps } from "./scanReport";
import { describe, expect, it } from "vitest";
import { allFindings, checkRows, headline, linkChecks } from "./scanReport";

const high = { id: "F-1", severity: "high", title: "Asks you to share a secret code", recommendation: "Never share it.", entity: "share the OTP" };
const low = { id: "F-2", severity: "low", title: "Something small", recommendation: "Look twice." };
const rulesOnly = (verdict, findings) => ({
    master_verdict: verdict,
    osint_results: [],
    llm_analysis: { findings, auto_extracted: { urls: [] }, ai_analysis: { ai_status: "not_configured" }, summary: { verdict, analysis_mode: "rules_only", ai_status: "not_configured", confidence: null } },
});
const link = { overall_verdict: "SAFE", findings: [], sources: [{ source: "VirusTotal", status: "not_configured" }, { source: "RDAP (registration)", status: "ok" }], whois: { registrar: "MarkMonitor Inc." } };

describe("scan report", () => {
    it("leads with the most severe finding and its advice", () => {
        expect(headline(rulesOnly("DANGEROUS", [low, high]))).toEqual({
            verdict: "DANGEROUS", title: "Dangerous. Asks you to share a secret code.", why: "2 warning signs found. Never share it.",
        });
    });

    it("never calls an unknown result safe", () => {
        const h = headline(rulesOnly("UNKNOWN", []));
        expect(h.title).toBe("No clear answer");
        expect(h.why).toContain("does not show it is safe");
        expect(h.why).toContain("not configured");
    });

    it("reads the verdict of a link scan and says which checks are missing", () => {
        const h = headline(link);
        expect(h.verdict).toBe("SAFE");
        expect(h.why).toContain("1 of 2 link checks ran.");
        expect(h.why).toContain("missing checks");
        expect(linkChecks(link)).toEqual([link]);
    });

    it("lists only link checks for a link, and marks the ones that did not run", () => {
        const rows = checkRows(link);
        expect(rows.map((r) => r.name)).not.toContain("AI model");
        expect(rows.find((r) => r.name === "VirusTotal")).toMatchObject({ ran: false, words: "Not configured" });
        expect(rows.find((r) => r.name === "Domain registration")).toMatchObject({ ran: true, words: "MarkMonitor Inc." });
    });

    it("keeps findings from every check, once each", () => {
        const r = { ...rulesOnly("DANGEROUS", [high]), email_forensics: { findings: [high, { id: "E-1" }] }, osint_results: [{ findings: [{ id: "O-1" }] }] };
        expect(allFindings(r).map((f) => f.id)).toEqual(["F-1", "E-1", "O-1"]);
    });
});

describe("nextSteps", () => {
    it("puts urgent advice first and leaves out remarks", () => {
        const f = (id, severity, recommendation) => ({ id, severity, recommendation });
        expect(nextSteps({ email_forensics: { findings: [f(1, "low", "Weigh together with the other findings."), f(2, "medium", "Check the address."), f(3, "high", "Do not reply."), f(4, "low", "On its own this does not mean this message is fake.")] } }))
            .toEqual(["Do not reply.", "Check the address."]);
    });
});
