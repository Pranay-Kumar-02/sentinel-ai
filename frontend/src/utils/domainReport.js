// Turns an /osint answer into what the domain page says. The field names are
// the server's (engines/osint.py): created, expires, updated, age_days.

import { normalizeVerdict } from "./riskCalculator";
import { nextSteps } from "./scanReport";

const DAY = 86_400_000;
const date = (v) => {
    const t = typeof v === "string" ? Date.parse(v) : NaN;
    return Number.isNaN(t) ? null : t;
};
export const dayText = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** Server flags start with a coloured emoji; the words are enough. */
export const plainFlag = (flag) => String(flag).replace(/^[^\p{L}\p{N}]+/u, "");

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "almost 26 years", "4 months", "12 days". */
export function ageWords(days) {
    if (days < 60) return plural(days, "day");
    if (days < 730) return plural(Math.floor(days / 30.44), "month");
    const years = days / 365.25;
    return years - Math.floor(years) > 0.85 ? `almost ${Math.ceil(years)} years` : `${Math.floor(years)} years`;
}

/** Tick marks for the registration line: whole years, or months for a short one. */
function ticks(from, to) {
    const out = [];
    const years = (to - from) / (365.25 * DAY);
    if (years > 3) {
        const step = [1, 2, 5, 10, 20].find((s) => years / s <= 7) ?? 50;
        for (let y = Math.ceil(new Date(from).getUTCFullYear() / step) * step; Date.UTC(y, 0) <= to; y += step) if (Date.UTC(y, 0) >= from) out.push({ t: Date.UTC(y, 0), text: String(y) });
        return out;
    }
    const step = [1, 2, 3, 6].find((s) => (years * 12) / s <= 7) ?? 6;
    const d = new Date(from);
    for (let m = d.getUTCMonth() + 1; ; m += 1) {
        const t = Date.UTC(d.getUTCFullYear(), m);
        if (t > to) return out;
        if (new Date(t).getUTCMonth() % step === 0) out.push({ t, text: new Date(t).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }) });
    }
}

/** The registration drawn to scale, or null when the record has no start date. */
export function registrationLife(result, now = Date.now()) {
    const w = result?.whois ?? {};
    const created = date(w.created);
    if (created === null || created > now) return null;
    const expires = date(w.expires);
    const end = Math.max(now, expires ?? now);
    const at = (t) => (end === created ? 1 : (t - created) / (end - created));
    const age = result.domain_age ?? {};
    return {
        created, expires, updated: date(w.updated),
        today: at(now), paid: expires === null ? null : at(expires),
        expired: expires !== null && expires < now,
        tone: age.is_very_new ? "high" : age.is_new ? "medium" : "ok",
        age: ageWords(Math.floor((now - created) / DAY)),
        ticks: ticks(created, end).map((x) => ({ ...x, at: at(x.t) })),
    };
}

/** What the domain runs on: address, name servers, host and place. */
export function runsOn(result) {
    const g = result?.ip_geolocation ?? {};
    const known = (v) => (typeof v === "string" && v.trim() && v !== "Unknown" ? v : null);
    const kind = [g.is_tor && "Tor exit", g.is_proxy && !g.is_tor && "Proxy or VPN", g.is_hosting && "Hosting company", g.is_mobile && "Mobile network"].filter(Boolean);
    return {
        ip: known(result?.ip),
        servers: (Array.isArray(result?.whois?.name_servers) ? result.whois.name_servers : []).filter(known).map((s) => s.toLowerCase()),
        host: known(g.isp) ?? known(g.org),
        org: known(g.org) !== known(g.isp) ? known(g.org) : null,
        network: known(g.as) ?? known(g.asname),
        place: [known(g.city), known(g.region), known(g.country)].filter((x, i, a) => x && a.indexOf(x) === i).join(", ") || null,
        near: Number.isFinite(g.lat) && Number.isFinite(g.lon) ? `${g.lat}, ${g.lon}` : null,
        timezone: known(g.timezone),
        kind,
    };
}

// "ip-api.com (hosting)" is in checks saved before December 2026.
const SOURCE = { "RDAP (registration)": "Registration (RDAP)", "IP location": "Hosting", "ip-api.com (hosting)": "Hosting (ip-api.com)", "Sentinel look-alike analysis": "Look-alike of a known brand" };
const STATUS = { ok: "Checked", pending: "Scan not finished", not_configured: "Not set up on this server", unavailable: "No answer" };

/** Rows for CheckRuns, in the server's words where it gave a result. */
export function sourceChecks(result) {
    const life = registrationLife(result);
    const typo = result?.typosquatting ?? {};
    const vt = result?.virustotal ?? {};
    const sb = result?.safe_browsing ?? {};
    const found = {
        "RDAP (registration)": life && `Registered ${new Date(life.created).getUTCFullYear()}`,
        "IP location": runsOn(result).kind[0] ?? runsOn(result).place,
        "ip-api.com (hosting)": runsOn(result).kind[0] ?? runsOn(result).place,
        "Sentinel look-alike analysis": typo.is_typosquatting ? `Imitates ${typo.matched_brand}` : "No match",
        VirusTotal: vt.total_engines ? `${vt.malicious ?? 0} of ${vt.total_engines} flagged it` : null,
        "Google Safe Browsing": sb.is_dangerous ? "Flagged" : sb.is_dangerous === false ? "Not listed" : null,
    };
    return (result?.sources ?? []).map((s) => ({
        name: SOURCE[s.source] ?? s.source,
        ran: s.status === "ok",
        words: (s.status === "ok" && found[s.source]) || STATUS[s.status] || s.status,
    })).sort((a, b) => b.ran - a.ran);
}

/** { verdict, title, why } for the head of the page. `verdict` is null when nothing was found to judge. */
export function domainHeadline(result) {
    const name = result.domain ?? result.url_analyzed;
    const rated = normalizeVerdict(result.overall_verdict);
    const findings = result.findings ?? [];
    const sources = result.sources ?? [];
    const ran = sources.filter((s) => s.status === "ok").length;
    const checks = sources.length ? `${ran} of ${sources.length} checks ran` : null;
    const life = registrationLife(result);

    if (!result.ip && !life && findings.length === 0) {
        return {
            verdict: null,
            title: `No records found for ${name}`,
            why: `No address and no registration record came back. It may not exist, or be mistyped.${checks ? ` Only ${checks}, so the server’s “${rated.toLowerCase()}” rating says very little.` : ""}`,
        };
    }
    if (rated === "SAFE") {
        const facts = [life && `Registered for ${life.age}`, result.typosquatting?.is_typosquatting === false && "not a look-alike of a known brand"].filter(Boolean).join(" and ");
        const gaps = sources.length > ran ? " The missing checks could still change this." : "";
        return {
            verdict: rated,
            title: `Nothing dangerous found on ${name}`,
            why: `${facts ? `${facts[0].toUpperCase()}${facts.slice(1)}. ` : ""}${checks ? `${checks}, so confidence is ${result.confidence}%.` : ""}${gaps}`.trim(),
        };
    }
    const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
    const top = [...findings].sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9))[0];
    const word = rated === "UNKNOWN" ? "No clear answer" : rated[0] + rated.slice(1).toLowerCase();
    return {
        verdict: rated,
        title: top ? `${word}. ${top.title}.` : `${word}: ${name}`,
        why: [top && (nextSteps(result)[0] ?? top.explanation), checks && `${checks}, so confidence is ${result.confidence}%.`].filter(Boolean).join(" "),
    };
}
