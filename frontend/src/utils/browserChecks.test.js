import { expect, it } from "vitest";
import { browserChecks, browserName, passkeyReady } from "./browserChecks";

it("names the browser, not the engine it is built on", () => {
    expect(browserName("Mozilla/5.0 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")).toBe("Edge 143");
    expect(browserName("Mozilla/5.0 Chrome/143.0.0.0 Safari/537.36")).toBe("Chrome 143");
    expect(browserName("Mozilla/5.0 Version/26.1 Safari/605.1.15")).toBe("Safari 26");
    expect(browserName("x")).toBe("Not recognised");
});
it("reports what is on and off, including blocked storage", () => {
    const read = (protocol, hostname, nav = {}) => Object.fromEntries(browserChecks({ nav: { userAgent: "", cookieEnabled: true, ...nav }, loc: { protocol, hostname }, storage: () => { throw new Error("blocked"); } }).map((r) => [r.name, r]));
    const bad = read("http:", "sentinel.example");
    expect(bad["Connection to Sentinel"]).toMatchObject({ ran: false, words: "not encrypted" });
    expect(bad["Saves your checks"].ran).toBe(false);
    expect(read("http:", "localhost")["Connection to Sentinel"].ran).toBe(true);
    expect(read("https:", "x", { globalPrivacyControl: true })["Tells sites not to sell your data"].ran).toBe(true);
});
it("treats a missing or failing passkey check as not ready", async () => {
    expect(await passkeyReady(undefined)).toBe(false);
    expect(await passkeyReady({ isUserVerifyingPlatformAuthenticatorAvailable: async () => { throw new Error("x"); } })).toBe(false);
    expect(await passkeyReady({ isUserVerifyingPlatformAuthenticatorAvailable: async () => true })).toBe(true);
});
