import { describe, expect, it } from "vitest";
import { duration, emailParties, emailRoute, hopTime, placeStops } from "./emailRoute";

const hop = (by, time, from = "a.example") => ({ raw: `from ${from} by ${by} with SMTP id 1; ${time}`, by_host: by, from_host: from, protocol: "SMTP", ip: "192.0.2.1" });
const email = (...hops) => ({ hop_chain: hops, authentication: { receiver: "mx.me.example" } });

describe("hopTime", () => {
    it("uses the time zone in the raw line", () => {
        expect(hopTime(hop("x", "Tue, 22 Dec 2026 09:02:10 -0700 (PDT)"))).toBe(Date.UTC(2026, 11, 22, 16, 2, 10));
    });
    it("does not guess a missing zone or time", () => {
        expect(hopTime(hop("x", "22 Dec 2026 09:02:10"))).toBeNull();
        expect(hopTime({ raw: "from a by b" })).toBeNull();
        expect(hopTime(null)).toBeNull();
    });
});

describe("duration", () => {
    it("names the two largest units", () => {
        expect([0, 3000, 738000, 3600000, 7440000, 266400000].map(duration)).toEqual(["0 s", "3 s", "12 min 18 s", "1 h", "2 h 4 min", "3 d 2 h"]);
    });
});

describe("emailRoute", () => {
    it("finds the longest wait and your own servers", () => {
        const r = emailRoute(email(
            hop("relay.bulk.example", "Tue, 22 Dec 2026 09:02:10 +0000"),
            hop("mx.me.example;", "Tue, 22 Dec 2026 01:14:28 -0800"),
            hop("inbox.me.example", "Tue, 22 Dec 2026 09:14:31 +0000"),
        ));
        expect(r).toMatchObject({ toScale: true, total: 741000, receivedAt: 1 });
        expect(r.longest).toMatchObject({ n: 2, wait: 738000 });
        expect(r.stops.map((s) => s.own)).toEqual([false, true, true]);
    });
    it("is not to scale when one step has no time", () => {
        const r = emailRoute(email(hop("a", "Tue, 22 Dec 2026 09:02:10 +0000"), hop("b", "yesterday")));
        expect(r).toMatchObject({ toScale: false, total: null, longest: null, receivedAt: -1 });
    });
    it("handles no hops at all", () => {
        expect(emailRoute({}).stops).toEqual([]);
        expect(emailRoute(null).toScale).toBe(false);
    });
});

describe("placeStops", () => {
    const place = (...times) => placeStops(emailRoute(email(...times.map((t) => hop("h", `Tue, 22 Dec 2026 ${t} +0000`)))), 1000);
    it("keeps the true place and moves only the number", () => {
        const p = place("09:02:10", "09:14:28", "09:14:31");
        expect(p[1].at).toBeCloseTo(996, 0);
        expect(p.map((s) => Math.round(s.x))).toEqual([0, 970, 1000]);
    });
    it("never runs back or leaves the line", () => {
        const p = place("09:00:05", "09:00:01", "09:00:03", "09:00:09");
        expect(p.map((s) => s.at)).toEqual([...p.map((s) => s.at)].sort((a, b) => a - b));
        expect(p.every((s) => s.x >= 0 && s.x <= 1000)).toBe(true);
    });
    it("spreads steps evenly when they share one second", () => {
        expect(place("09:00:00", "09:00:00", "09:00:00").map((s) => s.at)).toEqual([0, 500, 1000]);
    });
});

describe("emailParties", () => {
    it("reads the three domains", () => {
        expect(emailParties({
            sender_domain: "paypal.com",
            parsed_headers: { reply_to: "help <x@paypa1.example>" },
            display_name_analysis: { display_name: "PayPal", email_address: "s@paypal.com" },
            authentication: { domain_policy: { spf: { domain: "bulk.example" }, dmarc: { status: "present", policy: "reject" } } },
        })).toMatchObject({ from: "paypal.com", sentThrough: "bulk.example", reply: "paypa1.example", replyDiffers: true, dmarcPolicy: "reject" });
    });
    it("takes the sending domain from the receiving server, not from the visible address", () => {
        const mail = (dmarc_header) => ({ sender_domain: "paypal.com", authentication: { domain_policy: { spf: { domain: "paypal.com" } }, headers: { dmarc_header } } });
        expect(emailParties(mail("mx.me; spf=fail smtp.mailfrom=bounce@bulk.example; dkim=none")).sentThrough).toBe("bulk.example");
        expect(emailParties(mail("")).sentThrough).toBeNull();
    });
    it("sends replies to the sender when there is no Reply-To", () => {
        expect(emailParties({ parsed_headers: { from: "Ann <ann@a.example>" } })).toMatchObject({ from: "a.example", reply: "a.example", replyDiffers: false, sentThrough: null });
    });
});
