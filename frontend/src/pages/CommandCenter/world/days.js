// The last 31 days, for the ring round the Earth and the words beside it.

export const DAYS = 31;
const DAY = 86400000;

/** How many checks there were on each of the last 31 days in local time, today first. */
export function countDays(times, now = Date.now()) {
    const start = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }, today = start(now), out = new Array(DAYS).fill(0);
    for (const t of times) {
        const at = new Date(t).getTime();
        if (!Number.isFinite(at)) continue;
        const i = Math.round((today - start(at)) / DAY);
        if (i >= 0 && i < DAYS) out[i] += 1;
    }
    return out;
}
