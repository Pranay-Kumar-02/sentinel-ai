import { useEffect, useState } from "react";
import { BASE_URL } from "../utils/api";
import { TIER_ORDER } from "../utils/cvePriority";
import { noteCveFeeds } from "../utils/sources";

const KEEP_MS = 10 * 60_000;
const shared = { at: 0, data: null, inflight: null };

function load() {
    if (shared.data && Date.now() - shared.at < KEEP_MS) return Promise.resolve(shared.data);
    shared.inflight ??= fetch(`${BASE_URL}/cve/recent?days=7`)
        .then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            Object.assign(shared, { data, at: Date.now() });
            noteCveFeeds(data.feeds);
            return data;
        })
        .catch((err) => { noteCveFeeds("failed"); throw err; })
        .finally(() => { shared.inflight = null; });
    return shared.inflight;
}

/** Critical and high CVEs of the last 7 days, most urgent first. */
export function rankCves(data) {
    const rank = (c) => { const i = TIER_ORDER.indexOf(c.priority?.tier); return i < 0 ? TIER_ORDER.length : i; };
    const epss = (c) => c.priority?.epss?.score ?? 0;
    return [...(data.critical ?? []), ...(data.high ?? [])].sort((a, b) => rank(a) - rank(b) || epss(b) - epss(a) || (b.score ?? 0) - (a.score ?? 0));
}

/** { status: "loading" | "ready" | "failed", cves, feeds } */
export function useRecentCves() {
    const [state, setState] = useState({ status: "loading", cves: [], feeds: null });
    useEffect(() => {
        let on = true;
        load().then(
            (data) => on && setState({ status: "ready", cves: rankCves(data), feeds: data.feeds }),
            () => on && setState({ status: "failed", cves: [], feeds: null }),
        );
        return () => { on = false; };
    }, []);
    return state;
}
