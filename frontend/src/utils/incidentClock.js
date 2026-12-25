// The incident clock: works out each deadline from the rules in incidentRules.js.
// Everything stays in this browser.

import { defangText } from "./cmdCheck";
import { CHECKED, DUTIES, MOMENTS, WHAT, WHERE, WHO } from "./incidentRules";

const HOUR = 3_600_000, DAY = 86_400_000;
export const EMPTY = { name: "", contact: "", aware: null, who: [], what: [], where: [], moments: {}, sent: {}, evidence: null, started: false };
const list = (v, known) => (Array.isArray(v) ? v.filter((x) => known.some(([id]) => id === x)) : []);
const time = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const times = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([, v]) => time(v)));

/** What was kept in the browser, made safe to use: an older or damaged copy must not break the page. */
export function readIncident(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    return {
        name: String(r.name ?? ""), contact: String(r.contact ?? ""), aware: time(r.aware), who: list(r.who, WHO), what: list(r.what, WHAT), where: list(r.where, WHERE),
        moments: times(r.moments), sent: times(r.sent), evidence: r.evidence && typeof r.evidence === "object" ? r.evidence : null, started: r.started === true,
    };
}

/** The same day next month; the last day when the month is shorter. */
export function addMonths(t, n) {
    const d = new Date(t), day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d.getTime();
}

// ── Business days of the SEC ────────────────────────────────
const utc = (y, m, d) => Date.UTC(y, m, d);
const weekday = (t) => new Date(t).getUTCDay();
const nth = (y, m, day, n) => utc(y, m, 1 + ((day - weekday(utc(y, m, 1)) + 7) % 7) + (n - 1) * 7);
/** A holiday on a Saturday is kept on Friday, one on a Sunday on Monday. */
const kept = (t) => t + ({ 6: -DAY, 0: DAY }[weekday(t)] ?? 0);
function usHolidays(y) {
    const lastMonday = utc(y, 4, 31) - ((weekday(utc(y, 4, 31)) + 6) % 7) * DAY;
    return [kept(utc(y, 0, 1)), kept(utc(y + 1, 0, 1)), nth(y, 0, 1, 3), nth(y, 1, 1, 3), lastMonday, kept(utc(y, 5, 19)), kept(utc(y, 6, 4)), nth(y, 8, 1, 1), nth(y, 9, 1, 2), kept(utc(y, 10, 11)), nth(y, 10, 4, 4), kept(utc(y, 11, 25))];
}
const isOpen = (day) => weekday(day) % 6 !== 0 && !usHolidays(new Date(day).getUTCFullYear()).includes(day);

/** The day in Washington as "2026-12-31". An event on a closed day starts the count on, and includes, the next open day. */
export function businessDays(t, n) {
    const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(t).split("-").map(Number);
    let day = utc(y, m - 1, d), left = n;
    if (!isOpen(day)) { while (!isOpen(day)) day += DAY; left -= 1; }
    while (left > 0) { day += DAY; if (isOpen(day)) left -= 1; }
    return new Date(day).toISOString().slice(0, 10);
}
/** The end of a day in Washington. */
function endOfDay(date) {
    const noon = Date.parse(`${date}T12:00:00Z`);
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" }).format(noon));
    return noon + (12 + (12 - hour)) * HOUR;
}

// ── Deadlines ───────────────────────────────────────────────

function dueOf(rule, from, now) {
    if (!rule) return {};
    if (rule.dora) {
        const last = from.aware + 24 * HOUR, major = from.major;
        // Not classified within 24 hours is not late: the four hours then start with the classification.
        if (!major && now > last) return { waits: "major" };
        return { at: major ? (major > last ? major + 4 * HOUR : Math.min(major + 4 * HOUR, last)) : last };
    }
    const start = from[rule.from];
    if (!start) return { waits: rule.from };
    if (rule.hours) return { at: start + rule.hours * HOUR };
    if (rule.days) return { at: start + rule.days * DAY };
    if (rule.months) return { at: addMonths(start, rule.months) };
    const day = businessDays(start, rule.businessDays);
    return { at: endOfDay(day), day };
}

/** The duties that fit the answers, each step with its deadline. */
export function dutiesOf(incident, now = Date.now()) {
    const aware = Date.parse(incident.aware ?? "");
    if (Number.isNaN(aware)) return [];
    const moments = Object.fromEntries(Object.entries(incident.moments).map(([k, v]) => [k, Date.parse(v)]));
    return DUTIES.filter((d) => d.applies(incident) && (!d.since || aware >= Date.parse(d.since))).map((d) => {
        const from = { ...moments, aware };
        const steps = d.steps.map((s) => {
            const key = `${d.id}.${s.id}`, sent = incident.sent[key] ? Date.parse(incident.sent[key]) : null;
            const due = dueOf(s.due, from, now);
            if (sent) from[s.id] = sent;
            return { ...s, ...due, key, sent };
        });
        return { ...d, steps };
    });
}

/** What still has to go out, the most urgent first. */
export function openSteps(duties) {
    return duties.flatMap((d) => d.steps.filter((s) => s.at && !s.sent).map((s) => ({ duty: d, step: s, at: s.at }))).sort((a, b) => a.at - b.at);
}

export const cap = (s) => s[0].toUpperCase() + s.slice(1);
const two = (n) => String(n).padStart(2, "0");
/** "05:59:12", or "2 d 04 h" when it is far away. Never below zero. */
export function countdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s >= 48 * 3600) return `${Math.floor(s / 86400)} d ${two(Math.floor((s % 86400) / 3600))} h`;
    return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}
/** "5 h 59 min", in words for lists. */
export function span(ms) {
    const m = Math.max(0, Math.floor(Math.abs(ms) / 60_000));
    if (m < 60) return `${m} min`;
    if (m < 48 * 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
    return `${Math.floor(m / 1440)} days`;
}
export const moment = (t) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** A deadline in words. The SEC counts days, in Washington. */
export const dueText = (s) => (s.day ? `${new Date(`${s.day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}, in Washington` : moment(s.at));
/** For <input type="datetime-local">, in the time of this computer. */
export function toField(t) {
    if (!t) return "";
    const d = new Date(t);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const tooOld = (now = Date.now()) => now - Date.parse(CHECKED) > 120 * DAY;

/** For the bell: what is due within a day, or late. `text` is the stored incident. */
export function incidentAlerts(text, now = Date.now()) {
    let incident;
    try { incident = readIncident(JSON.parse(text)); } catch { return []; }
    if (!incident.started) return [];
    return openSteps(dutiesOf(incident, now)).filter((s) => s.at - now < DAY).map(({ duty, step, at }) => {
        const late = at < now;
        return {
            id: `incident-${step.key}-${late}`, tone: late ? "red" : "amber", source: "Incident Clock", linkPath: "/incident", note: `${late ? "was due" : "due"} ${dueText(step)}`,
            text: `${step.name} to ${duty.to} ${late ? "is late" : `is due in ${span(at - now)}`}`, timestamp: new Date(late ? at : Math.max(at - DAY, Date.parse(incident.aware))).toISOString(),
        };
    });
}

// ── What can be taken along ─────────────────────────────────

/** `e` is what evidenceOf (caseReport.js) took from a finished check. */
export function evidenceLines(e) {
    if (!e) return [];
    return [
        `${e.kind}: ${defangText(e.subject)}. ${e.title}`,
        ...(e.findings?.length ? [`Findings: ${e.findings.join("; ")}`] : []),
        ...(e.flaws?.length ? [`Known flaws: ${e.flaws.join(", ")}`] : []),
        ...(e.seen?.length ? [`Addresses and files: ${e.seen.join(", ")}`] : []),
    ];
}

const words = (ids, options) => options.filter(([id]) => ids.includes(id)).map(([, label]) => label).join("; ");
const GAP = "[fill in]";
const stamp = (t) => `${moment(t)} (${zone()}), ${new Date(t).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** A first draft. What nobody told Sentinel stays an open gap; nothing is made up. */
export function draftText(incident, duty, step) {
    const known = {
        aware: stamp(Date.parse(incident.aware)), what: words(incident.what, WHAT), contact: incident.contact,
        major: incident.moments.major && stamp(Date.parse(incident.moments.major)),
        evidence: evidenceLines(incident.evidence).join("\n  "),
    };
    return [
        `${step.name}${step.id === "people" ? "" : ` to ${duty.to}`}`,
        `${duty.law}. ${step.at ? `Due ${dueText(step)}.` : `${step.basis}.`}`,
        "", `Incident: ${incident.name || GAP}`,
        ...step.asks.map(([label, key]) => `${label}:\n  ${known[key] || GAP}`),
        "", "Draft made with Sentinel AI. Check every line before you send it.",
    ].join("\n");
}

const esc = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
const icsTime = (t) => `${new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
/** A line of a calendar file holds 75 bytes; the rest goes on the next line after a space. */
function fold(text) {
    const out = [""];
    let size = 0;
    for (const c of text) {
        const n = new TextEncoder().encode(c).length;
        if (size + n > 74) { out.push(" "); size = 1; }
        out[out.length - 1] += c;
        size += n;
    }
    return out.join("\r\n");
}
/** Open deadlines for any calendar, with an alarm. It names the report and the receiver, not the incident. */
export function toCalendar(duties, now = Date.now()) {
    const events = openSteps(duties).filter((s) => s.at > now).flatMap(({ duty, step, at }) => [
        "BEGIN:VEVENT", `UID:${step.key}-${at}@sentinel-ai`, `DTSTAMP:${icsTime(now)}`, `DTSTART:${icsTime(at)}`, `DTEND:${icsTime(at)}`,
        `SUMMARY:${esc(`Deadline: ${step.name}, ${duty.short ?? duty.to}`)}`, `DESCRIPTION:${esc(`${duty.law}. ${step.basis}. ${duty.how}`)}`,
        ...[at - now > 26 * HOUR ? "-P1D" : null, at - now > 2 * HOUR ? "-PT2H" : "-PT30M"].filter(Boolean).flatMap((t) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(`${step.name}, ${duty.short ?? duty.to}`)}`, `TRIGGER:${t}`, "END:VALARM"]),
        "END:VEVENT",
    ]);
    return `${["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sentinel AI//Incident Clock//EN", ...events, "END:VCALENDAR"].map(fold).join("\r\n")}\r\n`;
}

/** The same plain report as every other page, for the PDF. */
export function incidentReport(incident, duties, now = Date.now()) {
    const next = openSteps(duties)[0];
    return {
        kind: "Incident", subject: incident.name || "Incident without a name", verdict: null, title: "Incident reporting plan",
        summary: next ? `Next: ${next.step.name}, ${next.duty.short ?? next.duty.to}, ${next.at < now ? "was due" : "due"} ${dueText(next.step)}.` : "Every report with a fixed deadline is marked as sent.",
        when: null, text: null, findings: [], checks: [], flaws: [], links: [], seen: [], techniques: [],
        facts: [
            ["Noticed", stamp(Date.parse(incident.aware))], ["What happened", words(incident.what, WHAT)], ["Who we are", words(incident.who, WHO)], ["People affected live in", words(incident.where, WHERE)],
            ["Contact", incident.contact], ...Object.entries(incident.moments).filter(([k]) => MOMENTS[k]).map(([k, v]) => [MOMENTS[k], stamp(Date.parse(v))]),
            ["Evidence", evidenceLines(incident.evidence).join(". ")],
        ].filter(([, v]) => v),
        steps: duties.flatMap((d) => d.steps.map((s) => `${d.place}, ${s.name}, ${d.short ?? d.to}: ${s.sent ? `marked as sent ${moment(s.sent)}` : s.at ? `due ${dueText(s)}` : `${s.basis[0].toLowerCase()}${s.basis.slice(1)}`}. ${d.law}.`)),
        notes: ["This is not legal advice. A lawyer has to decide which laws apply.", `The legal texts were checked on ${CHECKED}. Contracts, insurers and other laws can have shorter limits.`, `Times are in the time zone ${zone()}.`],
    };
}
