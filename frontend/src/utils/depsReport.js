// Display helpers for the Dependency Risk page (backend: core/deps.py).

export function packageLabel(p) {
    if (!p) return "";
    return `${p.name}@${p.version}${p.ecosystem ? ` (${p.ecosystem})` : ""}`;
}

/** Plain-language upgrade advice for one package in the action plan. */
export function upgradeAdvice(a) {
    const fixable = a.vulns.length - a.unfixed;
    const plural = (n, w) => (n === 1 ? w : `${n} ${w}s`);
    const parts = [];
    if (a.urgent > 0) {
        parts.push(a.upgrade_urgent
            ? `Upgrade to ${a.upgrade_urgent} to fix the ${plural(a.urgent, "urgent issue")}`
            : `No fixed version is published for the ${plural(a.urgent, "urgent issue")}`);
        if (a.upgrade_to && a.upgrade_to !== a.upgrade_urgent) parts.push(`${a.upgrade_to} fixes all ${fixable} with a known fix`);
    } else if (a.upgrade_to) {
        parts.push(`Upgrade to ${a.upgrade_to} to fix ${fixable === 1 ? "it" : `all ${fixable} with a known fix`}`);
    }
    if (a.unfixed > 0) parts.push(`${a.unfixed} without a published fix`);
    return parts.join(" · ") || "No fixed version published";
}

/** Only https links from advisories are rendered. */
export function safeHttpsUrl(url) {
    try {
        const u = new URL(url);
        return u.protocol === "https:" ? u.href : null;
    } catch {
        return null;
    }
}

/** Read a picked file as text, refusing anything over the API's limit. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
