// Reads the servers an email passed through, and who it claims to be, out of
// the server's answer. Nothing is filled in: a step without a readable time
// says so, and then the route is not drawn to scale.

const tidy = (host) => String(host ?? "").replace(/[;,()[\]]+/g, "").trim();

/** The moment in a Received line. The time zone is only in the raw line. */
export function hopTime(hop) {
    const raw = String(hop?.raw ?? "");
    const stamp = raw.slice(raw.lastIndexOf(";") + 1).replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
    if (!/(?:[+-]\d{4}|GMT|UTC?|Z)$/i.test(stamp)) return null; // a time without a zone cannot be compared
    const t = Date.parse(stamp);
    return Number.isNaN(t) ? null : t;
}

/** "3 s", "12 min 18 s", "2 h 4 min", "3 d 2 h" */
export function duration(ms) {
    const s = Math.round(Math.abs(ms) / 1000);
    const units = [["d", 86400], ["h", 3600], ["min", 60], ["s", 1]];
    const i = units.findIndex(([, n]) => s >= n);
    if (i === -1) return "0 s";
    const [u, n] = units[i];
    const rest = units[i + 1] && Math.floor((s % n) / units[i + 1][1]);
    return `${Math.floor(s / n)} ${u}${rest ? ` ${rest} ${units[i + 1][0]}` : ""}`;
}

/**
 * { stops, toScale, total, longest, receivedAt }. Each stop is a server that
 * took the message: { n, host, from, ip, protocol, at, wait, raw, own }.
 * `own` is true from your mail server on: earlier lines can be faked.
 */
export function emailRoute(email) {
    const hops = email?.hop_chain ?? [];
    const receiver = tidy(email?.authentication?.receiver).toLowerCase();
    let stops = hops.map((hop, i) => ({
        n: i + 1, raw: hop.raw, host: tidy(hop.by_host) || null, from: tidy(hop.from_host) || null,
        ip: hop.ip, protocol: hop.protocol, at: hopTime(hop), wait: null,
    }));
    const receivedAt = receiver ? stops.findIndex((s) => s.host?.toLowerCase() === receiver) : -1;
    stops = stops.map((s, i) => ({
        ...s,
        own: receivedAt !== -1 && i >= receivedAt,
        wait: i > 0 && s.at !== null && stops[i - 1].at !== null ? s.at - stops[i - 1].at : null,
    }));
    const toScale = stops.length > 1 && stops.every((s) => s.at !== null);
    const total = toScale ? stops.at(-1).at - stops[0].at : null;
    const longest = toScale ? stops.slice(1).reduce((a, b) => (b.wait > a.wait ? b : a)) : null;
    return { stops, toScale, total, longest: longest?.wait > 0 ? longest : null, receivedAt };
}

/**
 * Where each stop goes on a line from 0 to `width`: `true` is its place in
 * time, `x` the place of its number, moved only as far as needed to be read.
 */
export function placeStops({ stops, toScale, total }, width, gap = 30) {
    if (stops.length === 1) return [{ at: 0, x: 0 }];
    let latest = -Infinity;
    const at = stops.map((s, i) => {
        if (!toScale || !(total > 0)) return (i / (stops.length - 1)) * width;
        latest = Math.max(latest, s.at); // clocks can disagree; the line never runs back
        return Math.min(width, ((latest - stops[0].at) / total) * width);
    });
    const step = Math.min(gap, width / (stops.length - 1));
    const x = [...at];
    for (let i = 1; i < x.length; i++) x[i] = Math.max(x[i], x[i - 1] + step);
    x[x.length - 1] = Math.min(x.at(-1), width);
    for (let i = x.length - 2; i >= 0; i--) x[i] = Math.min(x[i], x[i + 1] - step);
    return at.map((a, i) => ({ at: a, x: x[i] }));
}

const domainOf = (address) => String(address ?? "").match(/@([^\s>"]+)/)?.[1]?.toLowerCase() ?? null;

/**
 * The domain that really sent it, as your mail server recorded it. When that is
 * missing the server repeats the visible domain, which proves nothing, so that
 * is left out.
 */
function envelopeDomain(auth, from) {
    const seen = String(auth.headers?.dmarc_header ?? "").match(/smtp\.mailfrom=(?:[^\s;@]*@)?([^\s;]+)/i)?.[1]?.toLowerCase();
    if (seen) return seen;
    const domain = auth.domain_policy?.spf?.domain ?? null;
    return domain !== from ? domain : null;
}

/** Who it says it is from, who sent it, and where a reply goes. */
export function emailParties(email) {
    const h = email?.parsed_headers ?? {};
    const auth = email?.authentication ?? {};
    const name = email?.display_name_analysis?.display_name ?? null;
    const address = email?.display_name_analysis?.email_address ?? h.from ?? null;
    const from = email?.sender_domain || domainOf(address);
    const replyAddress = h.reply_to || null;
    const policy = auth.domain_policy ?? {};
    return {
        name, address, from,
        sentThrough: envelopeDomain(auth, from),
        reply: domainOf(replyAddress) ?? from,
        replyAddress,
        replyDiffers: Boolean(replyAddress) && domainOf(replyAddress) !== from,
        dmarcPolicy: policy.dmarc?.status === "present" ? policy.dmarc.policy : null,
    };
}
