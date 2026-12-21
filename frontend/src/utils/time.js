// Time display helpers.

/** Short, human description of how long ago an ISO timestamp was. */
export function formatRetrieved(iso, now = new Date()) {
    const t = iso ? new Date(iso) : null;
    if (!t || Number.isNaN(t.getTime())) return "time unknown";
    const mins = Math.round((now - t) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} min ago`;
    const hours = Math.round(mins / 60);
    if (hours < 48) return `${hours} h ago`;
    return t.toISOString().slice(0, 10);
}
