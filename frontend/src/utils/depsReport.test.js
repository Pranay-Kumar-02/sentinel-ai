import { describe, it, expect } from "vitest";
import { packageLabel, upgradeAdvice, safeHttpsUrl } from "./depsReport";

describe("depsReport", () => {
    it("labels packages", () => {
        expect(packageLabel({ name: "jinja2", version: "2.10", ecosystem: "PyPI" })).toBe("jinja2@2.10 (PyPI)");
        expect(packageLabel(null)).toBe("");
    });
    it("separates the urgent upgrade from the full one", () => {
        expect(upgradeAdvice({ vulns: Array(8).fill("x"), urgent: 4, upgrade_urgent: "2.17.1", upgrade_to: "2.25.4", unfixed: 0 }))
            .toBe("Upgrade to 2.17.1 to fix the 4 urgent issues · 2.25.4 fixes all 8 with a known fix");
        expect(upgradeAdvice({ vulns: ["a"], urgent: 0, upgrade_urgent: null, upgrade_to: "3.1.6", unfixed: 0 }))
            .toBe("Upgrade to 3.1.6 to fix it");
        expect(upgradeAdvice({ vulns: ["a", "b"], urgent: 1, upgrade_urgent: null, upgrade_to: null, unfixed: 2 }))
            .toBe("No fixed version is published for the urgent issue · 2 without a published fix");
    });
    it("never suggests an upgrade for a version that is malware", () => {
        expect(upgradeAdvice({ vulns: ["a", "b"], urgent: 2, upgrade_urgent: "2.0", upgrade_to: "2.0", unfixed: 0, malware: true }))
            .toBe("Remove it: this version is malware · Treat every computer that installed it as compromised");
    });
    it("renders only https advisory links", () => {
        expect(safeHttpsUrl("https://osv.dev/vulnerability/GHSA-1")).toBe("https://osv.dev/vulnerability/GHSA-1");
        expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
        expect(safeHttpsUrl("http://example.com")).toBeNull();
        expect(safeHttpsUrl(undefined)).toBeNull();
    });
});
