// What the malware feed says, in words and rows. Counts come from the reports.

import { countryName, feedView, utcTime } from "./watch";

// URLhaus tags in plain words. A tag without an entry is shown as it is.
const MEANING = {
    arm: "Files built for ARM chips, found in many routers and cameras.",
    mips: "Files built for MIPS chips, found in many home routers.",
    elf: "Programs for Linux devices and servers.",
    sh: "Shell scripts that install something on Linux.",
    exe: "Programs for Windows.",
    mozi: "A botnet that spreads through home routers and video recorders.",
    mirai: "A botnet made of cameras, routers and similar devices.",
    gafgyt: "A botnet that takes over routers and Linux devices.",
    devpopper: "A campaign that tricks software developers with fake job interviews.",
    clickfix: "Pages that talk people into pasting a harmful command.",
    "malware download": "A file URLhaus lists as malware, without a more exact name.",
};
export const meaningOf = (type) => MEANING[String(type ?? "").toLowerCase()] ?? null;

const HOST_NAMES = {
    "raw.githubusercontent.com": "GitHub’s file host",
    "github.com": "GitHub",
    "cdn.discordapp.com": "Discord’s file host",
    "drive.google.com": "Google Drive",
    "www.dropbox.com": "Dropbox",
};

export const hostOf = (i) => i.domain ?? i.ip ?? i.ioc ?? "Unknown host";

/** "Online", "Offline" or "Unknown": what URLhaus said when it was reported. */
export function stateOf(item) {
    const word = item.description?.match(/status: (\w+)/)?.[1];
    return word === "online" ? "Online" : word === "offline" ? "Offline" : "Unknown";
}

const count = (list, key) => {
    const m = new Map();
    for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
};
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const located = (list) => count(list.filter((i) => /^[A-Z]{2}$/.test(i.country ?? "")), (i) => i.country);

function whereWords(list) {
    const places = located(list);
    const servers = some(count(list, hostOf).length, "server");
    if (places.length === 0) return servers;
    return places.length === 1 ? `${servers} in ${countryName(places[0][0])}` : `${servers} in ${places.length} countries`;
}

/** { title, words } for the head of the page. */
export function feedHeadline(items) {
    const n = items.length;
    const [host, onHost] = count(items, hostOf)[0];
    if (n >= 5 && onHost / n >= 0.4) {
        const mine = items.filter((i) => hostOf(i) === host);
        const kinds = count(mine, (i) => i.type);
        const rest = items.filter((i) => hostOf(i) !== host);
        return {
            title: `${HOST_NAMES[host] ?? host} served ${rest.length ? `${onHost} of the last ${n}` : `all of the last ${n}`}`,
            words: [
                kinds.length === 1 ? `Every one carries ${kinds[0][0]}.` : `They carry ${kinds.length} kinds of malware.`,
                rest.length ? `The other ${rest.length === 1 ? "one sits" : `${rest.length} sit`} on ${whereWords(rest)}.` : meaningOf(kinds[0][0]),
            ].filter(Boolean).join(" "),
        };
    }
    const [type, ofType] = count(items, (i) => i.type)[0];
    if (n >= 5 && ofType / n >= 0.4) {
        return { title: `${type} is the tag on ${ofType === n ? `all ${n}` : `${ofType} of the last ${n}`} reports`, words: [meaningOf(type), `The reports point to ${whereWords(items)}.`].filter(Boolean).join(" ") };
    }
    const top = located(items)[0];
    return { title: `${some(n, "malware link")} just reported`, words: `They point to ${whereWords(items)}.${top && top[1] > 1 ? ` ${countryName(top[0])} has the most, ${top[1]}.` : ""}` };
}

const RANK = { CRITICAL: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };
export const severityWord = (s) => (s ? s[0] + s.slice(1).toLowerCase() : "Not rated");

/** One row for each server, malware, minute and state, newest first. */
export function feedRows(items) {
    const m = new Map();
    for (const i of items) {
        const key = [hostOf(i), i.type, String(i.timestamp).slice(0, 16), stateOf(i)].join("|");
        m.set(key, [...(m.get(key) ?? []), i]);
    }
    return [...m].map(([key, list]) => ({
        key, list, host: hostOf(list[0]), type: list[0].type, state: stateOf(list[0]), country: list[0].country, fresh: list.some((i) => i.isNew),
        time: String(list[0].timestamp).match(/\d\d:\d\d/)?.[0] ?? "", at: utcTime(list[0].timestamp),
        severity: list.reduce((a, i) => ((RANK[i.severity] ?? -1) > (RANK[a] ?? -1) ? i.severity : a), null),
    })).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

export const placesOf = (items) => feedView(items).places;

const MIN = 60_000;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 1440, 2880, 10080];

/** Reports for each malware, in time slots wide enough to read. */
export function arrivals(items, width) {
    const timed = items.map((i) => ({ type: i.type, t: utcTime(i.timestamp) })).filter((x) => x.t !== null);
    if (timed.length === 0 || width <= 0) return null;
    const first = Math.min(...timed.map((x) => x.t));
    const last = Math.max(...timed.map((x) => x.t));
    const span = Math.max(last - first, 5 * MIN);
    const pick = (px) => (STEPS.find((s) => ((s * MIN) / span) * width >= px) ?? STEPS.at(-1)) * MIN;
    const slot = pick(34);
    const start = Math.floor(first / slot) * slot;
    const end = Math.max(start + 5 * MIN, Math.floor(last / slot) * slot + slot);
    const step = pick(110);
    const ticks = [];
    for (let t = Math.ceil(start / step) * step; t <= end; t += step) ticks.push(t);
    const rows = count(timed, (x) => x.type).map(([type, total]) => ({
        type, total,
        slots: count(timed.filter((x) => x.type === type), (x) => Math.floor(x.t / slot) * slot).map(([t, n]) => ({ t: t + slot / 2, from: t, n })),
    }));
    return { start, end, slot, ticks, rows };
}
