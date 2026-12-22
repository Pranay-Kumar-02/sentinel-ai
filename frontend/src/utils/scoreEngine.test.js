import { beforeEach, describe, expect, it } from "vitest";
import { MIN_SCANS_FOR_SCORE, calculateScore, daysSinceLastScan, markCheckUsed, readScoreData } from "./scoreEngine";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const ago = (days) => new Date(NOW - days * 86_400_000).toISOString();
const scans = (n, verdict = "SAFE", days = 1) => Array.from({ length: n }, () => ({ verdict, timestamp: ago(days) }));
const base = { history: [], hasCVECheck: false, hasTyposquat: false, hasQRScan: false };

describe("calculateScore", () => {
    it("gives a new user no score, grade or factors", () => {
        const r = calculateScore(base, NOW);
        expect(r).toMatchObject({ ready: false, score: null, grade: null, factors: [] });
        expect(r.stats.daysSinceScan).toBeNull();
    });

    it("waits for the minimum number of scans", () => {
        expect(calculateScore({ ...base, history: scans(MIN_SCANS_FOR_SCORE - 1) }, NOW).ready).toBe(false);
        expect(calculateScore({ ...base, history: scans(MIN_SCANS_FOR_SCORE) }, NOW).ready).toBe(true);
    });

    it("adds up to the listed factors before clamping", () => {
        const r = calculateScore({ ...base, history: [...scans(2, "CRITICAL"), ...scans(1, "SUSPICIOUS")] }, NOW);
        const sum = 100 + r.factors.reduce((n, f) => n + f.points, 0);
        expect(r.score).toBe(sum);
        expect(r.score).toBe(60); // +5 active, -30 critical, -5 suspicious, -10 unused checks
    });

    it("stays between 0 and 100", () => {
        const best = { history: scans(12), hasCVECheck: true, hasTyposquat: true, hasQRScan: true };
        expect(calculateScore(best, NOW).score).toBe(100);
        const worst = [...scans(9, "CRITICAL", 40), ...scans(9, "DANGEROUS", 40), ...scans(9, "SUSPICIOUS", 40)];
        const low = calculateScore({ ...base, history: worst }, NOW).score;
        expect(low).toBeGreaterThanOrEqual(0);
        expect(low).toBeLessThan(40);
    });

    it("gives every deduction an action", () => {
        const r = calculateScore({ ...base, history: scans(3, "DANGEROUS", 40) }, NOW);
        const negatives = r.factors.filter((f) => f.type === "negative");
        expect(negatives.length).toBeGreaterThan(0);
        expect(negatives.every((f) => f.action)).toBe(true);
    });
});

describe("daysSinceLastScan", () => {
    it("uses the newest scan whatever the order, and never invents a number", () => {
        expect(daysSinceLastScan([{ timestamp: ago(9) }, { timestamp: ago(2) }], NOW)).toBe(2);
        expect(daysSinceLastScan([{ timestamp: "not a date" }, {}], NOW)).toBeNull();
    });
});

describe("stored activity", () => {
    beforeEach(() => {
        const store = new Map();
        globalThis.localStorage = {
            getItem: (k) => store.get(k) ?? null,
            setItem: (k, v) => store.set(k, String(v)),
        };
    });

    it("counts a check once it has been used", () => {
        expect(readScoreData().hasCVECheck).toBe(false);
        markCheckUsed("cve");
        expect(readScoreData()).toMatchObject({ hasCVECheck: true, hasTyposquat: false, hasQRScan: false });
    });

    it("treats broken history as empty", () => {
        localStorage.setItem("sentinel_scan_history", "{not json");
        expect(readScoreData().history).toEqual([]);
        localStorage.setItem("sentinel_scan_history", '{"a":1}');
        expect(readScoreData().history).toEqual([]);
    });
});
