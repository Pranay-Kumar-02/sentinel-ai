import { describe, expect, it } from "vitest";
import { breachMarks, breachYears, groupBreaches, hasPasswords, leakedTypes, levelOf } from "./breaches";

const b = (Name, BreachDate, DataClasses, more = {}) => ({ Name, Title: Name, BreachDate, DataClasses, ...more });
const list = [
    b("Old", "2019-03-01", ["Email addresses", "Passwords"]),
    b("New", "2024-06-01", ["Partial credit card data", "Names"]),
    b("Post", "2024-01-01", ["Physical addresses"]),
    b("Vague", "Unknown", ["Email addresses"]),
];

describe("breaches", () => {
    it("sorts by what leaked, then newest", () => {
        expect(groupBreaches(list).map((g) => [g.level, g.items.map((x) => x.Name)])).toEqual([["secrets", ["New", "Old"]], ["personal", ["Post"]], ["contact", ["Vague"]]]);
        expect(levelOf(b("x", "", ["Government issued IDs"]))).toBe("secrets");
        expect(levelOf(b("x", "", ["Shopping habits"]))).toBe("contact");
        expect(levelOf({})).toBe("contact");
    });
    it("draws every year up to now and counts the undated ones apart", () => {
        const { years, undated } = breachYears(list, new Date("2026-12-23"));
        expect([years[0].year, years.at(-1).year, years.length]).toEqual([2019, 2026, 8]);
        expect(years.reduce((n, y) => n + y.items.length, undated)).toBe(list.length);
        expect(undated).toBe(1);
        expect(breachYears([list[3]])).toEqual({ years: [], undated: 1 });
    });
    it("passes on the source's own doubts", () => {
        expect(breachMarks({ IsVerified: false, IsFabricated: true, IsSpamList: true, IsRetired: true, IsSensitive: true })).toHaveLength(5);
        expect(breachMarks({ IsVerified: true })).toEqual([]);
        expect(breachMarks({})).toEqual([]);
    });
    it("only calls a password a password", () => {
        expect(hasPasswords(b("x", "", ["Password hints"]))).toBe(false);
        expect(hasPasswords(b("x", "", ["Passwords"]))).toBe(true);
        expect(leakedTypes(list)[0]).toEqual(["Email addresses", 2]);
    });
});
