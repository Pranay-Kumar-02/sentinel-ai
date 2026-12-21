import { describe, it, expect } from "vitest";
import { defang, newSites, loadWatchlist, recordCheck, saveWatchlist } from "./ctWatch";

function memoryStorage() {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

describe("ctWatch", () => {
    it("defangs names", () => {
        expect(defang("paypal-login.com")).toBe("paypal-login[.]com");
        expect(defang("a.b.vercel.app")).toBe("a.b.vercel[.]app");
        expect(defang("localhost")).toBe("localhost");
    });
    it("marks only new sites to investigate", () => {
        const items = [
            { site: "old.com", status: "investigate" }, { site: "new.com", status: "investigate" },
            { site: "owned.com", status: "owned" },
        ];
        expect([...newSites(items, ["old.com"])]).toEqual(["new.com"]);
        expect(newSites(items, undefined).size).toBe(0);
    });
    it("keeps a bounded, deduplicated watchlist", () => {
        const s = memoryStorage();
        const result = { brand: "paypal", official_domain: "paypal.com", counts: { investigate: 1 }, items: [{ site: "x.com" }] };
        let list = recordCheck([], result, new Date("2026-12-21T00:00:00Z"));
        list = recordCheck(list, result, new Date("2026-12-22T00:00:00Z"));
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ target: "paypal.com", lastChecked: "2026-12-22T00:00:00.000Z", seen: ["x.com"] });
        saveWatchlist(list, s);
        expect(loadWatchlist(s)).toEqual(list);
        s.setItem("sentinel.ctwatch.v1", "{broken");
        expect(loadWatchlist(s)).toEqual([]);
    });
});
