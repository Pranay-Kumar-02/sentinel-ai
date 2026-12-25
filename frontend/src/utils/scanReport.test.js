import { nextSteps } from "./scanReport";
import { describe, expect, it } from "vitest";
import { scanCase } from "./caseReport";
import { allFindings, checkRows, headline, linkChecks, whatToDo } from "./scanReport";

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

describe("what a file can do", () => {
    const macro = { id: "F-9", severity: "high", confidence: "medium", title: "The Word file contains macros", entity: "word/vbaProject.bin", recommendation: "Do not press “Enable content”.", evidence: { items: ["word/vbaProject.bin"], count: 1 } };
    const small = { id: "F-8", severity: "low", title: "The file loads a picture from the internet", recommendation: "Read it in Protected View.", evidence: { items: ["https://a.example/x.png"], count: 1 } };
    const ai = (findings, ran = true) => ({
        master_verdict: "SUSPICIOUS", osint_results: [], forensics: { filename: "a.docx", findings, inspection: { ran, limits: [] } },
        llm_analysis: { findings: [], ai_analysis: { ai_status: "ok", explanation: "An ordinary letter.", recommended_actions: "1. No action is needed." }, summary: { verdict: "SAFE", analysis_mode: "ai", confidence: 90 } },
    });
    const inside = (r) => checkRows(r).find((x) => x.name === "Inside of the file");

    it("leads with it and puts its advice before the AI model's", () => {
        expect(headline(ai([small, macro])).title).toBe("Suspicious. The Word file contains macros.");
        expect(headline(ai([macro, { ...macro, id: "F-7", title: "The file loads its template from the internet", confidence: "high" }])).title).toContain("The file loads its template"); // the surer one
        expect(whatToDo(ai([small, macro]))).toEqual(["Do not press “Enable content”.", "No action is needed."]);
        expect(whatToDo(ai([small]))).toEqual(["No action is needed."]);
        expect(allFindings(ai([macro]))[0].places.map((p) => p.code)).toEqual(["word/vbaProject.bin"]);
    });
    it("never leaves a calm answer about a document without a caution", () => {
        const file = (verdict, file_type = "pdf") => ({ ...ai([]), master_verdict: verdict, forensics: { filename: "a.pdf", file_type, findings: [], inspection: { ran: true, limits: [] } } });
        expect(whatToDo(file("SAFE"))[0]).toMatch(/only if you expected it.*did not scan it for viruses/);
        expect(headline(file("SAFE")).why).toContain("This is not a virus scan.");
        expect(whatToDo(file("DANGEROUS"))).toEqual(["No action is needed."]);
        expect(whatToDo(file("SAFE", "image"))).toEqual(["No action is needed."]);
    });
    it("leads with the payment for an ordinary payment code, and says why the AI was not asked", () => {
        const pay = { id: "F-6", category: "payment", severity: "low", confidence: "high", title: "This code makes you pay, it does not pay you", recommendation: "Pay only if you want to send money.", evidence: { items: ["shop@okbank"], count: 1 } };
        const r = { master_verdict: "UNKNOWN", osint_results: [], forensics: { filename: "a.png", findings: [pay] }, llm_analysis: { findings: [], ai_analysis: { ai_status: "not_needed", explanation: "x", recommended_actions: [] }, summary: { verdict: "UNKNOWN", analysis_mode: "rules_only", ai_status: "not_needed", confidence: null } } };
        expect(headline(r)).toMatchObject({ verdict: "UNKNOWN", title: "This code makes you pay, it does not pay you." });
        expect(headline(r).why).toMatch(/^Pay only if.*not asked/);
        expect(whatToDo(r)).toEqual(["Pay only if you want to send money."]);
        expect(checkRows(r).find((x) => x.name === "AI model")).toMatchObject({ ran: false, words: "Not needed" });
    });
    it("says whether the inside was looked at, and stays silent for pictures and older answers", () => {
        expect(inside(ai([macro]))).toMatchObject({ ran: true, words: "1 finding" });
        expect(inside(ai([]))).toMatchObject({ ran: true, words: "Nothing found" });
        expect(inside(ai([], false))).toMatchObject({ ran: false, words: "Could not be opened" });
        expect(inside(ai([], null))).toBeUndefined();
        expect(inside(rulesOnly("UNKNOWN", []))).toBeUndefined();
    });
    it("reaches the exported report, with addresses made safe", () => {
        const two = { ...small, evidence: { items: ["https://a.example/x.png", "https://b.example/y.png"], count: 7 } };
        const c = scanCase(ai([two, macro]));
        expect(c.findings[0]).toMatchObject({ places: ["hxxps://a[.]example/x.png", "hxxps://b[.]example/y.png"], more: 2 });
        expect(c.findings[1].places).toEqual([]); // its one place is already in "Found"
        expect(c.steps[0]).toMatch(/Enable content/);
    });
});

describe("nextSteps", () => {
    it("puts urgent advice first and leaves out remarks", () => {
        const f = (id, severity, recommendation) => ({ id, severity, recommendation });
        expect(nextSteps({ email_forensics: { findings: [f(1, "low", "Weigh together with the other findings."), f(2, "medium", "Check the address."), f(3, "high", "Do not reply."), f(4, "low", "On its own this does not mean this message is fake.")] } }))
            .toEqual(["Do not reply.", "Check the address."]);
    });
});
