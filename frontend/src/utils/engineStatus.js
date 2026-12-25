// Status of each analysis engine for the Threat Scanner's Engine Results grid,
// read from the real /fullscan response (backend: main.py, core/analyzer.py,
// engines/osint.py). FIX: the grid previously read fields the backend never
// sends, so every scan showed "0/10 complete".

const OSINT_SOURCE = {
    virustotal: "VirusTotal",
    safebrowsing: "Google Safe Browsing",
    whois: "RDAP (registration)",
    geo: "ip-api.com (hosting)",
    typo: "Sentinel look-alike analysis",
};

const SOURCE_STATE = {
    ok: "complete",
    pending: "pending",
    not_configured: "skipped",
    unavailable: "error",
};

const SOURCE_LABEL = { not_configured: "Not configured", unavailable: "Unavailable", pending: "Scan pending" };

function osintEngine(osintResults, id) {
    if (!Array.isArray(osintResults) || osintResults.length === 0) {
        return { status: "skipped", value: "No links to check" };
    }
    const statuses = osintResults
        .map((o) => (o.sources ?? []).find((s) => s.source === OSINT_SOURCE[id])?.status)
        .filter(Boolean);
    if (statuses.length === 0) return { status: "skipped", value: null };
    // Done if it worked for any link; otherwise report why it did not.
    const status = statuses.includes("ok") ? "ok" : statuses[0];
    let value = SOURCE_LABEL[status] ?? null;
    if (status === "ok") {
        const first = osintResults[0];
        if (id === "typo") value = osintResults.some((o) => o.typosquatting?.is_typosquatting) ? "Look-alike found" : "None found";
        if (id === "geo") value = first.ip_geolocation?.country ?? null;
        if (id === "whois") value = typeof first.whois?.registrar === "string" ? first.whois.registrar : null;
    }
    return { status: SOURCE_STATE[status] ?? "skipped", value };
}

/** { status: complete|pending|skipped|error, value } for one engine id. */
export function engineState(result, id) {
    if (!result) return { status: "pending", value: null };
    const report = result.llm_analysis ?? result;
    const pre = report.pre_analysis ?? {};
    const ai = report.ai_analysis ?? {};
    const aiStatus = report.summary?.ai_status ?? ai.ai_status ?? (ai.verdict ? "ok" : undefined);

    switch (id) {
        case "llm":
            if (aiStatus === "ok") return { status: "complete", value: ai.verdict ?? null };
            if (aiStatus === "not_configured") return { status: "skipped", value: "Not configured" };
            if (aiStatus === "not_needed") return { status: "skipped", value: "Not needed" };
            if (aiStatus === "unavailable") return { status: "error", value: "No response" };
            return { status: "pending", value: null };
        case "urgency":
            return pre.urgency ? { status: "complete", value: `${pre.urgency.urgency_score}/100` } : { status: "pending", value: null };
        case "impersonation": {
            const imp = pre.impersonation;
            if (!imp) return { status: "pending", value: null };
            return { status: "complete", value: imp.impersonated_brands?.length ? imp.impersonated_brands.slice(0, 2).join(", ") : "None found" };
        }
        case "ioc": {
            const x = report.auto_extracted;
            if (!x) return { status: "pending", value: null };
            const n = (x.urls?.length ?? 0) + (x.emails?.length ?? 0) + (x.phone_numbers?.length ?? 0);
            return { status: "complete", value: n ? `${n} found` : "None found" };
        }
        case "mitre": {
            if (aiStatus !== "ok") return { status: "skipped", value: aiStatus === "not_needed" ? "Not needed" : "Needs AI" };
            return { status: "complete", value: report.mitre_techniques?.[0]?.id ?? "None mapped" };
        }
        default:
            return OSINT_SOURCE[id] ? osintEngine(result.osint_results, id) : { status: "skipped", value: null };
    }
}
