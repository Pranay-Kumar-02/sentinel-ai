import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { DaysNote, GapNote } from "./Notes";

const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, "");

test("the words for the gaps claim only what CISA’s list said", () => {
    expect(text(<GapNote told={false} count={0} />)).toContain("only an example");
    expect(text(<GapNote told count={0} />)).toContain("no gap");
    expect(text(<GapNote told count={1} />)).toBe("The gap is the one new flaw already used in attacks, from CISA KEV.");
    expect(text(<GapNote told count={4} />)).toBe("The 4 gaps are the new flaws already used in attacks, from CISA KEV.");
    // The shield shows seven at most.
    expect(text(<GapNote told count={12} />)).toBe("The gaps stand for the 12 new flaws already used in attacks, from CISA KEV. Seven are drawn.");
});

test("the words for the ring count real checks", () => {
    expect(text(<DaysNote days={[0, 0]} />)).toContain("A day lights up when you check something");
    expect(text(<DaysNote days={[1, 0]} />)).toContain("One is lit: one check in this browser");
    expect(text(<DaysNote days={[2, 1]} />)).toContain("2 are lit: 3 checks in this browser");
});
