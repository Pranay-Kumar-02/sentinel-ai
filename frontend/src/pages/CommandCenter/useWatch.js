// What both home pages show about the outside world. Every number comes from a live answer.

import { useMemo, useState } from "react";
import { useRecentCves } from "../../hooks/useRecentCves";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { exploited, feedView, situation } from "../../utils/watch";

export function useWatch() {
    const recent = useRecentCves();
    const { feed, error } = useThreatFeed({ maxItems: 100, intervalMs: 60_000 });
    const [today] = useState(() => new Date().toISOString().slice(0, 10));
    const [chosen, setChosen] = useState(null);
    const view = useMemo(() => feedView(feed), [feed]);
    const hot = useMemo(() => exploited(recent.cves), [recent.cves]);
    // Without CISA’s list nobody can say how many are used in attacks, so it is not zero.
    const told = recent.cves.length > 0 && (hot.length > 0 || Boolean(recent.feeds?.kev?.catalog_version));
    const next = recent.cves.filter((c) => !hot.includes(c)).slice(0, 5);
    const pick = view.hosts.find((h) => h.id === chosen);
    const target = pick?.at ?? (view.places[0] ? [view.places[0].lon, view.places[0].lat] : null);
    return { recent, feed, error, today, view, hot, told, next, target, chosen, setChosen, ...situation(recent, today) };
}
