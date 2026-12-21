// Exploitation-aware CVE priority tiers (backend: core/vulnintel.py).

export const TIER_ORDER = ["act", "attend", "track_closely", "track"];

export const TIER_STYLE = {
    act: { label: "Act now", color: "red", soft: "redSoft" },
    attend: { label: "Attend", color: "orange", soft: "orangeSoft" },
    track_closely: { label: "Track closely", color: "amber", soft: "amberSoft" },
    track: { label: "Track", color: "textMuted", soft: "bgSurface" },
};

export function tierStyle(tier) {
    return TIER_STYLE[tier] ?? TIER_STYLE.track;
}

/** One line describing which feed snapshots a ranking used. */
export function feedsLine(feeds) {
    if (!feeds) return null;
    const parts = [];
    const kev = feeds.kev ?? {};
    const epss = feeds.epss ?? {};
    parts.push(kev.catalog_version ? `CISA KEV ${kev.catalog_version} (${kev.entries.toLocaleString()} CVEs)` : "CISA KEV unavailable");
    parts.push(epss.score_date ? `EPSS scores of ${epss.score_date.slice(0, 10)}` : "EPSS unavailable");
    return `Ranked with ${parts.join(" · ")}`;
}

/** Percent rounded down so near-certain scores never display as 100%. */
export function pctFloor(x) {
    if (typeof x !== "number" || Number.isNaN(x)) return "—";
    return `${(Math.floor(x * 1000) / 10).toFixed(1)}%`;
}
