// Sorts breach records by what leaked and when. The groups are Sentinel's own
// reading of the data types; the breach sources give no severity.

const SECRETS = /password|credit card|bank account|financial data|government issued|passport number|social security|auth token|security question|encrypted keys|\bpins?\b/i;
const PERSONAL = /phone|physical address|date of birth|dates of birth|geographic|private message|health/i;

export const LEVELS = [
    ["secrets", "Passwords, payment or ID details", "Act on these first"],
    ["personal", "Phone, address or birth date", "Useful to someone who wants to fool you"],
    ["contact", "Email address, name or less", "Expect more spam and phishing"],
];

export const levelOf = (breach) => {
    const types = (breach.DataClasses ?? []).join("|");
    return SECRETS.test(types) ? "secrets" : PERSONAL.test(types) ? "personal" : "contact";
};
export const isSecret = (type) => SECRETS.test(type);
export const hasPasswords = (breach) => (breach.DataClasses ?? []).some((d) => /^(historical )?passwords$/i.test(d));

/** Milliseconds, or null for "Unknown" and unreadable dates. */
export function breachTime(breach) {
    const t = Date.parse(breach.BreachDate ?? "");
    return Number.isNaN(t) ? null : t;
}

/** What the record's own source says to be careful about. */
export function breachMarks(b) {
    return [
        b.IsVerified === false && "Unverified",
        b.IsFabricated && "Likely made up",
        b.IsSpamList && "Spam list",
        b.IsRetired && "Retired record",
        b.IsSensitive && "Sensitive site",
    ].filter(Boolean);
}

/** One column per year from the first breach to now: { years: [{ year, items }], undated }. */
export function breachYears(breaches, now = new Date()) {
    const dated = breaches.filter((b) => breachTime(b) !== null).sort((a, b) => breachTime(a) - breachTime(b));
    const undated = breaches.length - dated.length;
    if (dated.length === 0) return { years: [], undated };
    const yearOf = (b) => new Date(breachTime(b)).getUTCFullYear();
    const first = yearOf(dated[0]);
    const last = Math.max(now.getUTCFullYear(), yearOf(dated.at(-1)));
    return {
        years: Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, items: dated.filter((b) => yearOf(b) === first + i) })),
        undated,
    };
}

/** Breaches in the order to act on: what leaked, then newest. Undated last. */
export function groupBreaches(breaches) {
    return LEVELS.map(([level, title, note]) => ({
        level, title, note,
        items: breaches.filter((b) => levelOf(b) === level).sort((a, b) => (breachTime(b) ?? -Infinity) - (breachTime(a) ?? -Infinity) || String(a.Title).localeCompare(String(b.Title))),
    })).filter((g) => g.items.length > 0);
}

/** [[type, how many breaches include it]], most common first. */
export function leakedTypes(breaches) {
    const n = new Map();
    for (const b of breaches) for (const d of b.DataClasses ?? []) n.set(d, (n.get(d) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
