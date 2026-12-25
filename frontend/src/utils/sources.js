// What Sentinel's outside sources last said about themselves. Nothing here is
// guessed: a source is "unknown" until a real response has reported on it.

const state = { cve: null, engines: {}, scannedAt: null };
const listeners = new Set();
let snapshot = { ...state };

function change(patch) {
    Object.assign(state, patch);
    snapshot = { ...state };
    listeners.forEach((fn) => fn());
}

export const getSources = () => snapshot;
export function subscribeSources(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** `feeds` from a CVE response, or "failed". */
export function noteCveFeeds(feeds) {
    change({ cve: feeds ?? null });
}

const NAMES = { VirusTotal: "virustotal", "Google Safe Browsing": "safebrowsing" };

/** Reads the engine states out of a finished scan. */
export function noteScan(result) {
    const report = result?.llm_analysis ?? result ?? {};
    const engines = { ...state.engines };
    const ai = report.summary?.ai_status ?? report.ai_analysis?.ai_status;
    if (ai && ai !== "not_needed") engines.ai = ai; // says nothing about whether the model works
    const checks = Array.isArray(result?.osint_results) ? result.osint_results : [result ?? {}];
    for (const check of checks) {
        for (const s of check.sources ?? []) if (NAMES[s.source]) engines[NAMES[s.source]] = s.status;
    }
    change({ engines, scannedAt: Date.now() });
}

const ENGINE = { ok: "answered", pending: "scan pending", not_configured: "not set up", unavailable: "no answer" };
const day = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** Every row of the strip: [name, words, working]. */
export function sourceRows({ alive, feed, feedError, sources }) {
    const { cve, engines } = sources;
    const kev = cve?.kev?.catalog_version && day(cve.kev.catalog_version.replaceAll(".", "-"));
    const epss = cve?.epss?.score_date && day(cve.epss.score_date);
    const asked = cve === "failed" ? "no answer" : cve ? "unavailable" : "not asked yet";
    const newest = feed[0]?.timestamp?.match(/\d\d:\d\d/)?.[0];
    const engine = (id) => [ENGINE[engines[id]] ?? "known after a scan", engines[id] === "ok"];
    return [
        ["Server", alive === null ? "checking" : alive ? "online" : "offline", alive === true],
        ["CISA KEV", kev ?? asked, Boolean(kev)],
        ["EPSS", epss ?? asked, Boolean(epss)],
        ["URLhaus", newest ? `${newest} UTC` : feedError ? (/not configured/i.test(feedError) ? "not set up" : "no answer") : "checking", Boolean(newest)],
        ["AI model", ...engine("ai")],
        ["VirusTotal", ...engine("virustotal")],
        ["Safe Browsing", ...engine("safebrowsing")],
    ];
}

const PLAN = { ok: "Ready", pending: "Ready", not_configured: "Not set up on this server", unavailable: "No answer last time" };

/** Rows for CheckRuns before a check: Sentinel's own work, and outside engines as last seen. */
export const ready = (name) => ({ name, words: "Ready", ran: true });
export const plannedEngine = (name, status) => ({ name, words: PLAN[status] ?? "Known after a scan", ran: ["ok", "pending"].includes(status) });
export const plannedLinkChecks = (engines) => [
    ready("Domain registration and hosting"),
    ready("Look-alike of a known brand"),
    plannedEngine("VirusTotal", engines.virustotal),
    plannedEngine("Google Safe Browsing", engines.safebrowsing),
];
