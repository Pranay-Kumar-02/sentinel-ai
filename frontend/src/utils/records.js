// Views of the checks kept in this browser.

import { normalizeVerdict } from "./riskCalculator";

const DAY = 86_400_000;
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export const KIND = { message: "Message", url: "Link", domain: "Domain", email: "Email", screenshot: "Screenshot", qr: "QR code", pdf: "PDF", docx: "Word file" };

/** The last `days` days, oldest first: [{ day, items }]. */
export function byDay(history, days, now = Date.now()) {
    const today = new Date(midnight(now));
    const list = Array.from({ length: days }, (_, i) => {
        const d = new Date(today);
        d.setDate(d.getDate() - (days - 1 - i)); // calendar days, so clock changes do not shift them
        return { day: d.getTime(), items: [] };
    });
    const at = new Map(list.map((d) => [d.day, d]));
    for (const h of history) at.get(midnight(h.timestamp))?.items.push(h);
    return list;
}

/** Checks under the day they were made: [{ day, title, items }]. */
export function dayGroups(history, now = Date.now()) {
    const groups = [];
    for (const h of history) {
        const day = midnight(h.timestamp);
        if (groups.at(-1)?.day !== day || groups.length === 0) groups.push({ day, title: dayTitle(day, now), items: [] });
        groups.at(-1).items.push(h);
    }
    return groups;
}

export function dayTitle(day, now = Date.now()) {
    if (!Number.isFinite(day)) return "Date unknown";
    const back = Math.round((midnight(now) - day) / DAY);
    if (back === 0) return "Today";
    if (back === 1) return "Yesterday";
    return new Date(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

/** One cell of a spreadsheet file. A leading = + - @ would run as a formula, so it gets a quote in front. */
function cell(value) {
    const s = String(value ?? "");
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
}

export function toCsv(history) {
    const rows = history.map((h) => [h.timestamp, KIND[h.scanType] ?? h.scanType, normalizeVerdict(h.verdict), h.riskScore || "", h.input]);
    return [["When (UTC)", "Kind", "Verdict", "Risk score", "What was checked"], ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

/** The first point of each score step: where a bar starts and ends, from 100 down or up. */
export function scoreSteps(factors, start = 100) {
    let at = start;
    return factors.map((f) => {
        const from = at;
        at += f.points;
        return { ...f, from, to: at };
    });
}
