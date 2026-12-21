import { describe, it, expect } from "vitest";
import { defangText, describeSteps, EXAMPLE_COMMAND, VERDICT_META, CONTEXT_OPTIONS } from "./cmdCheck";

describe("cmdCheck", () => {
    it("defangs every URL in a text", () => {
        expect(defangText("mshta https://bad.example.invalid/p.hta and http://1.2.3.4:80/x"))
            .toBe("mshta hxxps://bad[.]example[.]invalid/p.hta and hxxp://1[.]2[.]3[.]4:80/x");
        expect(defangText("ftp://files.example.invalid/a")).toBe("fxp://files[.]example[.]invalid/a");
        expect(defangText("no links here")).toBe("no links here");
        expect(defangText(null)).toBe("");
    });
    it("keeps only text steps", () => {
        expect(describeSteps(["Hides its window", "", 3, null])).toEqual(["Hides its window"]);
        expect(describeSteps(undefined)).toEqual([]);
    });
    it("example points only at a reserved test domain", () => {
        expect(EXAMPLE_COMMAND).toContain(".invalid/");
        expect(EXAMPLE_COMMAND).not.toMatch(/https?:\/\/(?![\w.-]+\.invalid\/)/);
    });
    it("has a label for every verdict and context", () => {
        for (const v of ["DANGEROUS", "SUSPICIOUS", "UNKNOWN"]) expect(VERDICT_META[v].label).toBeTruthy();
        expect(CONTEXT_OPTIONS.map((c) => c.value)).toEqual(["told_by_page", "installing", "unknown"]);
    });
});
