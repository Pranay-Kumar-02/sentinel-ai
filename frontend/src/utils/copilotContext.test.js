import { describe, expect, it } from "vitest";
import { copilotContext } from "./copilotContext";

describe("copilotContext", () => {
    it("is empty before any check", () => expect(copilotContext({})).toBe(""));

    it("gives the verdict, the reason and the sender checks as words", () => {
        const text = copilotContext({
            scanResult: { master_verdict: "DANGEROUS", llm_analysis: { summary: { attack_type: "Phishing" }, ai_analysis: { ai_status: "ok", explanation: "It asks for an OTP." } } },
            emailResult: { master_verdict: "SAFE", email_forensics: { authentication: { spf: { status: "pass" }, dkim: { status: "fail" } } } },
        });
        expect(text).toContain("Last message check: DANGEROUS, Phishing. It asks for an OTP.");
        expect(text).toContain("SPF pass, DKIM fail, DMARC unknown");
        expect(text).not.toContain("[object");
    });

    it("stays under the server's limit", () => {
        const long = { master_verdict: "SAFE", llm_analysis: { ai_analysis: { ai_status: "ok", explanation: "x".repeat(9000) } } };
        expect(copilotContext({ scanResult: long }).length).toBeLessThanOrEqual(3000);
    });
});
