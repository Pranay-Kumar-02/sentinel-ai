// Helpers for the Certificate Transparency watch page (backend: core/ctwatch.py).

export const STATUS_META = {
    investigate: { label: "Investigate", tone: "red", help: "No evidence that the brand owns it" },
    inactive: { label: "Inactive", tone: "muted", help: "No longer in DNS (expired or taken down)" },
    owned: { label: "Likely brand-owned", tone: "green", help: "DNS or registrar evidence points to the brand" },
    official: { label: "Your domain", tone: "green", help: "The domain you entered" },
};

/** paypal-login.com -> paypal-login[.]com, so a name can't be clicked or auto-linked. */
export function defang(name) {
    if (!name) return "";
    const i = name.lastIndexOf(".");
    return i <= 0 ? name : `${name.slice(0, i)}[.]${name.slice(i + 1)}`;
}

/** Sites to review that were not present at the previous check. */
export function newSites(items, previouslySeen) {
    if (!previouslySeen) return new Set();
    const seen = new Set(previouslySeen);
    return new Set(items.filter((i) => i.status === "investigate" && !seen.has(i.site)).map((i) => i.site));
}

const KEY = "sentinel.ctwatch.v1";

export function loadWatchlist(storage = globalThis.localStorage) {
    try {
        const v = JSON.parse(storage?.getItem(KEY) ?? "[]");
        return Array.isArray(v) ? v.filter((w) => typeof w?.target === "string") : [];
    } catch {
        return [];
    }
}

/** Record a check: newest first, at most 20 entries, the sites seen kept for "new since". */
export function recordCheck(list, result, now = new Date()) {
    const target = result.official_domain ?? result.brand;
    const entry = {
        target,
        lastChecked: now.toISOString(),
        seen: result.items.map((i) => i.site),
        investigate: result.counts.investigate,
    };
    return [entry, ...list.filter((w) => w.target !== target)].slice(0, 20);
}

export function saveWatchlist(list, storage = globalThis.localStorage) {
    try {
        storage?.setItem(KEY, JSON.stringify(list));
    } catch {
        /* storage full or blocked: the watchlist is a convenience */
    }
}

/**
 * Where each site's certificates sit between the oldest and newest date in the
 * list, as percentages, so the page can draw them on one shared line.
 */
export function certificateSpans(items) {
    const t = (iso) => Date.parse(iso ?? "");
    const dated = items.filter((i) => Number.isFinite(t(i.first_seen)) && Number.isFinite(t(i.last_seen)));
    if (dated.length === 0) return { spans: new Map(), from: null, to: null };
    const first = dated.reduce((a, b) => (t(b.first_seen) < t(a.first_seen) ? b : a)).first_seen;
    const last = dated.reduce((a, b) => (t(b.last_seen) > t(a.last_seen) ? b : a)).last_seen;
    const all = Math.max(1, t(last) - t(first));
    const spans = new Map(dated.map((i) => {
        const width = Math.max(1.5, ((t(i.last_seen) - t(i.first_seen)) / all) * 100);
        return [i.site, { left: Math.min(100 - width, ((t(i.first_seen) - t(first)) / all) * 100), width }];
    }));
    return { spans, from: first, to: last };
}
