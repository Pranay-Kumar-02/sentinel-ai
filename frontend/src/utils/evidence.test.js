import { describe, expect, it } from "vitest";
import { traceEvidence } from "./evidence";

const TEXT = "URGENT: Your HDFC account will be blocked today.\nVerify now at http://hdfc-kyc-verify.example/login and share the OTP you receive.";
// The four findings a real /fullscan returned for this message.
const FINDINGS = [
    { entity: "share the OTP", severity: "high" },
    { entity: "hdfc", severity: "medium" },
    { entity: "Your HDFC account will be blocked", severity: "medium" },
    { entity: "verify now, urgent, blocked, otp, kyc", severity: "medium" },
];
const marked = (r, n) => r.parts.filter((p) => p.marks.includes(n)).map((p) => p.text);

describe("traceEvidence", () => {
    const r = traceEvidence(TEXT, FINDINGS);

    it("never changes the text", () => {
        expect(r.parts.map((p) => p.text).join("")).toBe(TEXT);
    });

    it("numbers findings in reading order and marks their exact words", () => {
        expect(r.findings.map((f) => f.entity.slice(0, 9))).toEqual(["verify no", "Your HDFC", "hdfc", "share the"]);
        expect(marked(r, 1)).toEqual(["URGENT", "Verify now", "kyc"]);
        expect(marked(r, 2)).toEqual(["Your HDFC account will be blocked"]);
        expect(marked(r, 3)).toEqual(["hdfc"]);
        expect(marked(r, 4)).toEqual(["share the OTP"]);
    });

    it("leaves a finding unmarked when its words are not in the text", () => {
        const none = traceEvidence("Hello there", [{ entity: "share the OTP", severity: "high" }, { severity: "low" }]);
        expect(none.parts).toHaveLength(1);
        expect(none.findings.every((f) => !f.matched)).toBe(true);
    });

    it("does not match inside a longer word", () => {
        expect(traceEvidence("paypaling", [{ entity: "paypal", severity: "low" }]).findings[0].matched).toBe(false);
    });

    it("keeps both findings when they point at the same words", () => {
        const both = traceEvidence("share the OTP", [{ entity: "share the OTP", severity: "high" }, { entity: "otp", severity: "low" }]);
        expect(both.parts.at(-1)).toMatchObject({ text: "OTP", severity: "high" });
        expect(both.parts.at(-1).marks).toHaveLength(2);
    });

    it("copes with empty text and special characters", () => {
        expect(traceEvidence("", FINDINGS).findings).toHaveLength(4);
        expect(marked(traceEvidence("Win $500 (now)", [{ entity: "$500 (now)", severity: "low" }]), 1)).toEqual(["$500 (now)"]);
    });
});
