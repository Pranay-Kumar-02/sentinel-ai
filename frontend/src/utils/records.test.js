import { expect, it } from "vitest";
import { byDay, dayGroups, scoreSteps, toCsv } from "./records";

const now = new Date(2026, 11, 23, 15).getTime();
const at = (d, h = 9) => new Date(2026, 11, d, h).toISOString();
const scan = (d, x = {}) => ({ id: `${d}`, timestamp: at(d), verdict: "SAFE", scanType: "url", input: "example.com", ...x });

it("puts each check on its calendar day", () => {
    const days = byDay([scan(23), scan(22), scan(22), scan(1)], 14, now);
    expect(days).toHaveLength(14);
    expect(days.at(-1).items).toHaveLength(1);
    expect(days.at(-2).items).toHaveLength(2);
    expect(days.reduce((n, d) => n + d.items.length, 0)).toBe(3); // the 1st is older than 14 days
});
it("names days in words", () => {
    expect(dayGroups([scan(23), scan(22), scan(22), scan(20), scan(20, { timestamp: "bad" })], now).map((g) => [g.title, g.items.length])).toEqual([["Today", 1], ["Yesterday", 2], [expect.stringMatching(/^Sunday,? 20 December 2026$/), 1], ["Date unknown", 1]]);
});
it("writes a spreadsheet file that cannot run formulas", () => {
    const csv = toCsv([scan(23, { input: '=HYPERLINK("http://x")', riskScore: 0 }), scan(22, { input: 'say "hi", now' })]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain('"say ""hi"", now"');
    expect(csv.split("\r\n")).toHaveLength(3);
});
it("runs the score from 100 through every point", () => {
    expect(scoreSteps([{ points: 5 }, { points: -15 }]).map((s) => [s.from, s.to])).toEqual([[100, 105], [105, 90]]);
});
