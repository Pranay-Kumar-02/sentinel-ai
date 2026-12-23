// What this browser tells a page about its own safety. Read here, sent nowhere.

const NAMES = [["Edge", /Edg\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Firefox", /Firefox\/(\d+)/], ["Chrome", /Chrome\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]];

export function browserName(ua) {
    for (const [name, re] of NAMES) {
        const m = ua.match(re);
        if (m) return `${name} ${m[1]}`;
    }
    return "Not recognised";
}

/** [{ name, words, ran }]: `ran` false marks something that is off. */
export function browserChecks({ nav = navigator, loc = location, storage = () => window.localStorage } = {}) {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(loc.hostname);
    let keeps = false;
    try { keeps = Boolean(storage()); } catch { /* blocked */ }
    const gpc = nav.globalPrivacyControl === true;
    const dnt = nav.doNotTrack === "1";
    return [
        { name: "Connection to Sentinel", ran: loc.protocol === "https:" || local, words: loc.protocol === "https:" ? "encrypted" : local ? "on this computer" : "not encrypted" },
        { name: "Browser", ran: true, words: browserName(nav.userAgent) },
        { name: "Tells sites not to sell your data", ran: gpc, words: gpc ? "on" : "off, optional" },
        { name: "Do Not Track", ran: dnt, words: dnt ? "on" : "off, optional" },
        { name: "Cookies", ran: nav.cookieEnabled, words: nav.cookieEnabled ? "allowed" : "blocked" },
        { name: "Saves your checks", ran: keeps, words: keeps ? "yes, in this browser" : "no, storage is blocked" },
    ];
}

/** Whether this device can sign in with a passkey, which cannot be phished like a password. */
export async function passkeyReady(api = globalThis.PublicKeyCredential) {
    try {
        return Boolean(await api?.isUserVerifyingPlatformAuthenticatorAvailable?.());
    } catch {
        return false;
    }
}
