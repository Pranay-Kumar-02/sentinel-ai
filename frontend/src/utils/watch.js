// Turns the live feeds into what the Command Center says. Counts come from the
// answers themselves; when a source did not answer, the words say that.

const NUMBER = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const isExploited = (c) => Boolean(c.priority?.kev) || c.ssvc?.exploitation === "active";

export const exploited = (cves) => cves.filter(isExploited);

/** "2026-12-22 17:17:10 UTC" or an NVD time without a zone, as milliseconds. */
export function utcTime(text) {
    const t = Date.parse(`${String(text ?? "").replace(" UTC", "").trim().replace(" ", "T")}Z`);
    return Number.isNaN(t) ? null : t;
}

export const shortDay = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** { title, words } for the head of the page. */
export function situation({ status, cves, feeds }, today) {
    if (status === "loading") return { title: "Reading this week’s flaws", words: "Asking the National Vulnerability Database. This can take a few seconds." };
    if (status === "failed") return { title: "This week’s flaws could not be loaded", words: "The database or the Sentinel server did not answer. Everything else here still works." };
    if (cves.length === 0) return { title: "No flaws came back", words: "The database returned no critical or high flaws for the last 7 days. It may be busy, so check again later." };
    const now = exploited(cves);
    if (now.length === 0) {
        return feeds?.kev?.catalog_version
            ? { title: "No listed flaw is known to be exploited", words: `None of the ${cves.length} critical and high flaws listed from the last 7 days is on CISA’s exploited list.` }
            : { title: `${cves.length} critical and high flaws this week`, words: "CISA’s exploited list did not answer, so Sentinel cannot say which of these are being used in attacks." };
    }
    const due = now.map((c) => c.priority?.kev?.due_date).filter(Boolean);
    const past = due.filter((d) => d < today).length;
    const one = now.length === 1;
    const late = past === 0 ? "" : past === now.length ? ` The date CISA set for fixing ${one ? "it" : "each one"} has passed.` : ` For ${past} of them, the date CISA set has passed.`;
    return {
        title: `${NUMBER[now.length] ?? now.length} new ${one ? "flaw is" : "flaws are"} being exploited now`,
        words: `Published in the last 7 days.${late} If you run ${one ? "it" : "any of these"}, patch or isolate it today.`,
    };
}

const group = (items, key) => {
    const m = new Map();
    for (const x of items) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); }
    return [...m.values()].sort((a, b) => b.length - a.length);
};

const names = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code) {
    try { return /^[A-Z]{2}$/.test(code ?? "") ? names.of(code) : "Unknown place"; } catch { return code; }
}

/** 1 minute, 2 minutes. */
export const minutesText = (n) => `${n} ${n === 1 ? "minute" : "minutes"}`;

/** The feed as hosts, places, types and the minutes it spans. */
export function feedView(items) {
    const located = items.filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lon));
    const times = items.map((i) => utcTime(i.timestamp)).filter((t) => t !== null);
    return {
        count: items.length,
        minutes: times.length > 1 ? Math.max(1, Math.round((Math.max(...times) - Math.min(...times)) / 60_000)) : null,
        hosts: group(items, (i) => `${i.domain ?? i.ip ?? i.ioc}|${i.type}`).map((l) => ({
            id: l[0].id, host: l[0].domain ?? l[0].ip ?? l[0].ioc ?? "Unknown host", type: l[0].type, count: l.length, country: l[0].country,
            time: l[0].timestamp?.match(/\d\d:\d\d/)?.[0] ?? "", at: Number.isFinite(l[0].lat) && Number.isFinite(l[0].lon) ? [l[0].lon, l[0].lat] : null,
        })),
        places: group(located, (i) => i.country ?? `${i.lat},${i.lon}`).map((l) => ({ name: countryName(l[0].country), count: l.length, lon: l[0].lon, lat: l[0].lat })),
        types: group(items, (i) => i.type ?? "Unknown").map((l) => ({ type: l[0].type ?? "Unknown", count: l.length })),
    };
}

/** Where the sun is overhead at time `t`, as [lon, lat]. Good to about a degree. */
export function sunAt(t) {
    const d = new Date(t);
    const hours = d.getUTCHours() + d.getUTCMinutes() / 60;
    const day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1;
    return [(12 - hours) * 15, -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365)];
}
