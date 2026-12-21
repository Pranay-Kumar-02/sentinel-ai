// Text helpers for third-party content.

/**
 * Turn an HTML snippet (e.g. a Have I Been Pwned breach description) into
 * plain text. DOMParser builds an inert document: scripts don't run and
 * images don't load, so this is safe for untrusted input. The result is
 * rendered by React as text, never as HTML.
 */
export function htmlToText(html) {
    if (!html) return "";
    if (typeof DOMParser === "undefined") {
        return String(html).replace(/<[^>]*>/g, "");
    }
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** Shorten text to at most `max` characters, adding an ellipsis when cut. */
export function truncate(text, max) {
    if (!text || text.length <= max) return text ?? "";
    return text.slice(0, max).trimEnd() + "…";
}
