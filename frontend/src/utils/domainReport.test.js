import { describe, expect, it } from "vitest";
import { ageWords, domainHeadline, registrationLife, runsOn, sourceChecks } from "./domainReport";

const now = Date.parse("2026-12-23T00:00:00Z");
const base = (over = {}) => ({
    domain: "wikipedia.org", ip: "198.51.100.7", overall_verdict: "SAFE", confidence: 60, findings: [], risk_flags: [],
    whois: { created: "2001-01-13T00:12:14Z", expires: "2028-01-13T00:12:14Z", updated: "2026-12-17T00:00:00Z", name_servers: ["NS0.WIKIMEDIA.ORG"] },
    domain_age: { age_days: 9474, is_new: false, is_very_new: false }, typosquatting: { is_typosquatting: false },
    ip_geolocation: { city: "Singapore", region: "Singapore", country: "Singapore", isp: "Wikimedia", org: "Wikimedia", is_hosting: true, is_proxy: false },
    sources: [{ source: "RDAP (registration)", status: "ok" }, { source: "VirusTotal", status: "not_configured" }], ...over,
});

describe("registrationLife", () => {
    it("reads the server's field names and draws to scale", () => {
        const life = registrationLife(base(), now);
        expect(life.today).toBeCloseTo((now - Date.parse("2001-01-13T00:12:14Z")) / (Date.parse("2028-01-13T00:12:14Z") - Date.parse("2001-01-13T00:12:14Z")), 6);
        expect(life).toMatchObject({ paid: 1, expired: false, tone: "ok", age: "almost 26 years" });
        expect(life.ticks.map((t) => t.text)).toEqual(["2005", "2010", "2015", "2020", "2025"]);
    });
    it("marks new, lapsed and open-ended registrations", () => {
        const at = (whois, domain_age = {}) => registrationLife(base({ whois, domain_age }), now);
        expect(at({ created: "2026-12-19", expires: "2027-12-19" }, { is_new: true, is_very_new: true })).toMatchObject({ tone: "high", age: "4 days" });
        expect(at({ created: "2026-12-05" }, { is_new: true })).toMatchObject({ tone: "medium", paid: null, today: 1 });
        const lapsed = at({ created: "2020-01-01", expires: "2025-01-01" });
        expect(lapsed.expired).toBe(true);
        expect(lapsed.paid).toBeLessThan(lapsed.today);
        expect(at({ error: "No record" })).toBeNull();
        expect(at({ created: "Unknown" })).toBeNull();
    });
    it("never runs out of ticks on a one-day-old name", () => expect(registrationLife(base({ whois: { created: "2026-12-22" } }), now).ticks).toEqual([]));
});

it("puts ages in words", () => expect([0, 1, 45, 200, 800, 9474].map(ageWords)).toEqual(["0 days", "1 day", "45 days", "6 months", "2 years", "almost 26 years"]));

it("says each place name once", () => expect(runsOn(base())).toMatchObject({ place: "Singapore", kind: ["Hosting company"], org: null, servers: ["ns0.wikimedia.org"] }));

it("says why each check gave nothing", () => {
    expect(sourceChecks(base())).toEqual([{ name: "Registration (RDAP)", ran: true, words: "Registered 2001" }, { name: "VirusTotal", ran: false, words: "Not set up on this server" }]);
});

describe("domainHeadline", () => {
    it("never calls a name with no records safe", () => {
        const head = domainHeadline(base({ domain: "nosuch.example", ip: null, whois: { error: "x" }, ip_geolocation: { error: "x" } }));
        expect(head.verdict).toBeNull();
        expect(head.title).toBe("No records found for nosuch.example");
        expect(head.why).toContain("1 of 2 checks ran");
    });
    it("states how much was checked next to a safe answer", () => {
        const head = domainHeadline(base());
        expect(head.title).toBe("Nothing dangerous found on wikipedia.org");
        expect(head.why).toContain("1 of 2 checks ran, so confidence is 60%. The missing checks could still change this.");
    });
    it("leads with the worst finding", () => {
        const head = domainHeadline(base({ overall_verdict: "SUSPICIOUS", findings: [{ title: "Small", severity: "low" }, { title: "Domain imitates 'paypal'", severity: "high", explanation: "Why.", recommendation: "Use the real site." }] }));
        expect(head).toMatchObject({ verdict: "SUSPICIOUS", title: "Suspicious. Domain imitates 'paypal'." });
        expect(head.why).toContain("Use the real site.");
    });
});
