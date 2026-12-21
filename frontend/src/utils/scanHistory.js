// Helpers for the browser-local scan history.

/** Number of history entries whose timestamp falls on the same local day as `now`. */
export function countScansToday(history, now = new Date()) {
    const day = now.toDateString();
    return (Array.isArray(history) ? history : []).filter((h) => {
        const t = h?.timestamp ? new Date(h.timestamp) : null;
        return t && !Number.isNaN(t.getTime()) && t.toDateString() === day;
    }).length;
}
