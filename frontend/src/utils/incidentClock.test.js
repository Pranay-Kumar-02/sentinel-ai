import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY, addMonths, businessDays, countdown, draftText, dutiesOf, incidentAlerts, incidentReport, openSteps, readIncident, span, toCalendar, tooOld } from "./incidentClock";
import { evidenceOf } from "./caseReport";
import { DUTIES } from "./incidentRules";

const T = "2026-12-21T09:30:00.000Z"; // a Monday
const inc = (more) => ({ ...EMPTY, aware: T, ...more });
const at = (duties, key) => { const s = duties.flatMap((d) => d.steps).find((x) => x.key === key); return s.at ? new Date(s.at).toISOString().slice(0, 16) : s.waits ?? null; };
const ids = (more) => dutiesOf(inc(more)).map((d) => d.id);

describe("which laws fit", () => {
    it("needs both a role and an event", () => {
        expect(ids({ who: ["india"], what: ["service"] })).toEqual(["certin"]);
        expect(ids({ who: ["india"], what: ["flaw"] })).toEqual([]);
        expect(ids({ who: ["maker"], what: ["flaw", "product"] })).toEqual(["cra-flaw", "cra-incident"]);
        expect(ids({ what: ["data"], where: ["eu", "uk"] })).toEqual(["gdpr", "ukgdpr"]);
        expect(ids({ who: ["listed"], what: ["service"] })).toEqual(["sec"]);
        expect(ids({ who: ["india"] })).toEqual([]);
    });
    it("uses DORA instead of NIS2 for a financial firm", () => {
        expect(ids({ who: ["essential", "finance"], what: ["service"] })).toEqual(["dora"]);
        expect(ids({ who: ["essential"], what: ["service"] })).toEqual(["nis2"]);
    });
    it("does not ask for a Cyber Resilience Act report from before it applied", () => {
        expect(dutiesOf({ ...inc({ who: ["maker"], what: ["flaw"] }), aware: "2026-09-10T10:00:00Z" })).toEqual([]);
    });
});

describe("deadlines", () => {
    it("counts hours from the minute it was noticed", () => {
        const d = dutiesOf(inc({ who: ["india", "maker"], what: ["flaw", "data"], where: ["eu"] }));
        expect(at(d, "certin.report")).toBe("2026-12-21T15:30");
        expect(at(d, "cra-flaw.early")).toBe("2026-12-22T09:30");
        expect(at(d, "cra-flaw.notice")).toBe("2026-12-24T09:30");
        expect(at(d, "gdpr.notice")).toBe("2026-12-24T09:30");
        expect(at(d, "gdpr.people")).toBeNull();
    });
    it("starts a later clock only when its own moment is known", () => {
        const a = { who: ["maker"], what: ["flaw", "product"] };
        const before = dutiesOf(inc(a));
        expect([at(before, "cra-flaw.final"), at(before, "cra-incident.final")]).toEqual(["fix", "notice"]);
        const after = dutiesOf(inc({ ...a, moments: { fix: "2026-12-23T08:00:00Z" }, sent: { "cra-incident.notice": "2026-12-23T10:00:00Z" } }));
        expect(at(after, "cra-flaw.final")).toBe("2027-01-06T08:00");
        expect(at(after, "cra-incident.final")).toBe("2027-01-23T10:00");
    });
    it("DORA: four hours after classifying, never past 24 hours, unless classified later", () => {
        const first = (major, now) => at(dutiesOf(inc({ who: ["finance"], what: ["service"], moments: major ? { major } : {} }), Date.parse(now ?? T)), "dora.early");
        expect(first()).toBe("2026-12-22T09:30");
        expect(first(undefined, "2026-12-22T10:00:00Z")).toBe("major"); // not classified yet: waiting, not late
        expect(first("2026-12-21T11:00:00Z")).toBe("2026-12-21T15:00");
        expect(first("2026-12-22T08:00:00Z")).toBe("2026-12-22T09:30");
        expect(first("2026-12-23T08:00:00Z")).toBe("2026-12-23T12:00");
    });
    it("SEC: four business days, without weekends and holidays, in Washington", () => {
        expect(businessDays(Date.parse("2026-12-14T15:00:00Z"), 4)).toBe("2026-12-18"); // Monday to Friday
        expect(businessDays(Date.parse("2026-12-21T15:00:00Z"), 4)).toBe("2026-12-28"); // Christmas is a Friday
        expect(businessDays(Date.parse("2026-12-19T15:00:00Z"), 4)).toBe("2026-12-24"); // Saturday: Monday is day one
        expect(businessDays(Date.parse("2026-12-15T03:00:00Z"), 4)).toBe("2026-12-18"); // still Monday there
        expect(businessDays(Date.parse("2027-07-01T15:00:00Z"), 4)).toBe("2027-07-08"); // 4 July on a Sunday, kept on Monday
        expect(businessDays(Date.parse("2027-12-30T15:00:00Z"), 4)).toBe("2028-01-06"); // New Year on a Saturday, kept on Friday
        expect(at(dutiesOf(inc({ who: ["listed"], what: ["data"], moments: { material: "2026-12-14T15:00:00Z" } })), "sec.report")).toBe("2026-12-19T05:00");
        expect(at(dutiesOf(inc({ who: ["listed"], what: ["data"], moments: { material: "2027-07-12T15:00:00Z" } })), "sec.report")).toBe("2027-07-17T04:00"); // summer time
    });
    it("a month ends on the last day when the next one is shorter", () => {
        const next = (y, m, d) => { const r = new Date(addMonths(new Date(y, m, d, 10).getTime(), 1)); return [r.getFullYear(), r.getMonth(), r.getDate(), r.getHours()]; };
        expect(next(2027, 0, 31)).toEqual([2027, 1, 28, 10]);
        expect(next(2026, 11, 31)).toEqual([2027, 0, 31, 10]);
    });
    it("puts the most urgent open report first and leaves out what was sent", () => {
        const a = { who: ["india"], what: ["data"], where: ["eu"] };
        expect(openSteps(dutiesOf(inc(a))).map((s) => s.step.key)).toEqual(["certin.report", "gdpr.notice"]);
        expect(openSteps(dutiesOf(inc({ ...a, sent: { "certin.report": T } }))).map((s) => s.step.key)).toEqual(["gdpr.notice"]);
    });
});

describe("words and files", () => {
    afterEach(() => vi.useRealTimers());
    it("writes the time left", () => {
        expect(countdown(6 * 3_600_000 - 1000)).toBe("05:59:59");
        expect(countdown(-5000)).toBe("00:00:00");
        expect(countdown(52 * 3_600_000)).toBe("2 d 04 h");
        expect([span(59 * 60_000), span(90 * 60_000), span(120 * 60_000), span(-72 * 3_600_000)]).toEqual(["59 min", "1 h 30 min", "2 h", "3 days"]);
    });
    it("leaves gaps in a draft instead of making something up, and never the text that was checked", () => {
        const report = { kind: "Email", subject: "Invoice", title: "Dangerous.", text: "SECRET BODY", findings: [{ title: "Sender is not proved" }], flaws: [], seen: [{ value: "a.example", type: "domain-name" }, { value: "https://bad.example/x", type: "url", bad: { source: "VirusTotal" } }] };
        const i = inc({ who: ["india"], what: ["service"], evidence: evidenceOf(report) });
        const [duty] = dutiesOf(i), text = draftText(i, duty, duty.steps[0]);
        expect(text).toContain("Our systems were broken into or stopped");
        expect(text).toContain("Systems affected:\n  [fill in]");
        expect(text).toContain("hxxps://bad[.]example/x (listed by VirusTotal), a[.]example");
        expect(text).not.toContain("SECRET");
    });
    it("makes a calendar file that names no incident and folds long lines", () => {
        const i = inc({ name: "Project Falcon", who: ["india", "maker"], what: ["product", "service"] });
        const ics = toCalendar(dutiesOf(i), Date.parse(T));
        expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
        expect(ics).toContain("DTSTART:20261221T153000Z");
        expect(ics).not.toContain("Falcon");
        expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
        for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
        expect(toCalendar(dutiesOf(i), Date.parse("2028-01-01"))).not.toContain("VEVENT");
    });
    it("reads a damaged copy without breaking", () => {
        for (const bad of [null, "x", [], { who: "india", what: [1, "data"], aware: "yesterday", sent: { a: 5 }, moments: null }]) expect(dutiesOf(readIncident(bad))).toEqual([]);
        expect(readIncident({ what: ["data", "zzz"] }).what).toEqual(["data"]);
    });
    it("says in the report what is due and that it is not legal advice", () => {
        const i = inc({ who: ["india"], what: ["service"] });
        const r = incidentReport(i, dutiesOf(i), Date.parse(T));
        expect(r.steps).toHaveLength(1);
        expect(r.notes[0]).toMatch(/not legal advice/);
    });
    it("rings the bell within a day of a deadline and again when it is late", () => {
        const text = JSON.stringify(inc({ started: true, who: ["india"], what: ["data"], where: ["eu"] })), t = Date.parse(T), H = 3_600_000;
        expect(incidentAlerts(text, t + H).map((a) => a.text)).toEqual(["Report to CERT-In is due in 5 h"]);
        const late = incidentAlerts(text, t + 50 * H);
        expect(late.map((a) => [a.text, a.tone])).toEqual([["Report to CERT-In is late", "red"], ["Notification to your data protection authority is due in 22 h", "amber"]]);
        expect(late[0].timestamp).toBe("2026-12-21T15:30:00.000Z");
        expect([incidentAlerts("{"), incidentAlerts(JSON.stringify(inc({ who: ["india"], what: ["data"] })), t)]).toEqual([[], []]);
    });
    it("links every rule to its source and warns when the check of the laws is old", () => {
        for (const d of DUTIES) expect(d.url).toMatch(/^https:\/\/(eur-lex\.europa\.eu|www\.cert-in\.org\.in|ico\.org\.uk|www\.sec\.gov)\//);
        expect([tooOld(Date.parse("2027-01-10")), tooOld(Date.parse("2027-06-01"))]).toEqual([false, true]);
    });
});
