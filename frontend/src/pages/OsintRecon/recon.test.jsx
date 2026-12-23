// @vitest-environment happy-dom
// The four Recon pages, against answers in the server's own shapes.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../context/ThemeContext";
import { loadWatchlist, saveWatchlist } from "../../utils/ctWatch";
import BreachMonitor from "../Workspace/BreachMonitor";
import CTWatch from "../Workspace/CTWatch";
import TyposquatWatchdog from "../Workspace/TyposquatWatchdog";
import OsintRecon from ".";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
window.scrollTo = vi.fn();
let root;
const go = vi.fn();
const text = () => document.body.textContent;
const mount = (Page) => { root = createRoot(document.body.appendChild(document.createElement("div"))); act(() => root.render(<ThemeProvider><Page onNavigate={go} /></ThemeProvider>)); };
const answer = (body, status = 200) => { globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(body), { status })); };
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const ask = async (value) => {
    act(() => {
        const box = document.querySelector(".look-form input");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(box, value);
        box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => { document.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await settle();
};
const button = (name) => [...document.querySelectorAll("button")].find((x) => x.textContent.includes(name));
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; localStorage.clear(); go.mockClear(); });

const finding = (over) => ({ id: "F-1", category: "reputation", title: "2 engines flag it", severity: "medium", confidence: "low", confidence_reason: "only 2 of 90 engines", source: "VirusTotal", source_url: "https://www.virustotal.com/gui/x", retrieved_at: new Date().toISOString(), explanation: "Weak signal.", recommendation: "Look for more.", limitations: "Stale scans.", false_positive_notes: "Common on popular sites.", ...over });
const domain = (over) => ({
    domain: "paypa1-secure.net", ip: "203.0.113.9", url_analyzed: "https://paypa1-secure.net/login", overall_verdict: "SUSPICIOUS", confidence: 60, risk_score: 40, cached: true, retrieved_at: new Date().toISOString(),
    risk_flags: ["🚨 Typosquatting: Impersonating 'paypal'", "ℹ️ IP is a hosting/datacenter IP"], checks_unavailable: ["VirusTotal"],
    whois: { registrar: "Some Registrar", created: "2020-05-01T00:00:00Z", expires: "2030-05-01T00:00:00Z", updated: "2026-01-02T00:00:00Z", country: "IS", name_servers: ["ns1.host.example"], status: ["client hold"] },
    ip_geolocation: { ip: "203.0.113.9", country: "Iceland", region: "Capital", city: "Reykjavik", isp: "Hoster ehf", org: "Org ehf", is_hosting: true, is_proxy: true, lat: 64.1, lon: -21.9 },
    virustotal: { malicious: 2, suspicious: 1, harmless: 60, undetected: 27, total_engines: 90, verdict: "MALICIOUS" }, safe_browsing: { is_dangerous: false },
    typosquatting: { is_typosquatting: true, matched_brand: "paypal", technique: "Brand name embedded in domain" }, domain_age: { age_days: 2400 },
    findings: [finding({ id: "a", severity: "low", title: "Low one", source_url: "javascript:alert(1)" }), finding({ id: "b", severity: "high", title: "High one" })],
    sources: [{ source: "VirusTotal", status: "ok" }, { source: "RDAP (registration)", status: "ok" }, { source: "Google Safe Browsing", status: "not_configured" }], ...over,
});

describe("OSINT Recon", () => {
    it("shows every record the server sent", async () => {
        answer(domain());
        mount(OsintRecon);
        await ask("paypa1-secure.net");
        for (const words of ["Suspicious. High one.", "Registered 1 May 2020", "Paid until 1 May 2030", "Record updated 2 Jan 2026", "Some Registrar", "203.0.113.9", "Hoster ehf", "Reykjavik, Capital, Iceland", "ns1.host.example", "Client hold", "2 of 90 engines", "60", "27", "Proxy or VPN, Hosting company", "Org ehf", "64.1, -21.9", "Brand name embedded in domain (paypal)", "40 of 100", "Impersonating 'paypal'", "Saved answer from", "Not set up on this server", "https://paypa1-secure.net/login"]) expect(text()).toContain(words);
    });
    it("keeps severity and confidence apart, worst first, and never links an unsafe address", async () => {
        answer(domain());
        mount(OsintRecon);
        await ask("x.example");
        expect([...document.querySelectorAll(".ns-find h3")].map((h) => h.textContent)).toEqual(["High one", "Low one"]);
        expect(document.querySelector(".ns-find").textContent).toMatch(/High, low confidence/);
        expect(text()).toContain("only 2 of 90 engines");
        const links = [...document.querySelectorAll(".ns-find a")];
        expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://www.virustotal.com/gui/x"]);
        expect(links[0].getAttribute("rel")).toContain("noopener");
    });
    it("does not call an incomplete check proof of safety", async () => {
        answer(domain({ overall_verdict: "SAFE", findings: [], typosquatting: { is_typosquatting: false } }));
        mount(OsintRecon);
        await ask("x.example");
        expect(text()).toContain("These could not run: VirusTotal. This is not proof that it is safe.");
    });
    it("keeps what was typed and gives the server's reason when it fails", async () => {
        answer({ detail: "Too many requests." }, 429);
        mount(OsintRecon);
        await ask("x.example");
        expect(document.querySelector("[role=alert]").textContent).toContain("The check did not finish");
        expect(document.querySelector(".look-form input").value).toBe("x.example");
    });
});

describe("Look-alike Domains", () => {
    const names = { original_domain: "signal.org", name: "signal", tld: ".org", total_permutations: 98, registered_count: 2, risk_level: "MEDIUM", registered: [{ domain: "signa1.org", live: true, status_code: 200 }, { domain: "signal.io", live: false }] };
    it("marks the changed letters and hands a name over", async () => {
        answer(names);
        mount(TyposquatWatchdog);
        act(() => document.querySelector("input[type=checkbox]").click());
        await ask("Signal.org");
        expect(fetch.mock.calls[0][0]).toMatch(/\/typosquat\/check\?domain=signal\.org&check_live=true$/);
        expect([...document.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["1", ".io"]);
        for (const words of ["2 names close to signal.org are in use", "Opens a website (200)", "No website opened", "1 of 2 did", "medium (1 to 5)", "DMARC"]) expect(text()).toContain(words);
        act(() => button("signa1.org").click());
        expect(go).toHaveBeenCalledWith("/osint");
        act(() => root.unmount());
        answer(domain());
        mount(OsintRecon);
        await settle();
        expect(JSON.parse(fetch.mock.calls[0][1].body).url).toBe("signa1.org");
    });
    it("says when nothing was found", async () => {
        answer({ ...names, registered: [], registered_count: 0, risk_level: "SAFE" });
        mount(TyposquatWatchdog);
        await ask("signal.org");
        expect(text()).toContain("No close copies of signal.org found");
    });
});

describe("Certificate Watch", () => {
    const site = (over) => ({ site: "signal-login.example", status: "investigate", evidence: [], risk_score: 40, signals: ["Lure words next to the brand: login"], registrar: "Reg", names: ["signal-login.example"], name_count: 12, certificates: 3, issuers: ["Let's Encrypt"], first_seen: "2026-01-01", last_seen: "2026-06-01", crtsh_url: "https://crt.sh/?q=x", ...over });
    const found = (over) => ({ completeness: "complete", completeness_note: "Ran to completion.", brand: "signal", official_domain: "signal.org", certificates_found: 20, sites: 2, counts: { investigate: 1, inactive: 0, owned: 1, official: 0 }, items: [site(), site({ site: "signal.art", status: "owned", evidence: ["Same registrar"] })], newest_certificate: "2026-10-05", source: "crt.sh", checked_at: new Date().toISOString(), limitations: ["Exact names only."], ...over });
    it("shows the evidence and remembers a finished search", async () => {
        answer(found());
        mount(CTWatch);
        await ask("signal.org");
        for (const words of ["1 site using “signal” may not be yours", "signal-login[.]example", "Lure words", "3 certificates, Let's Encrypt", "Registrar: Reg", "and 11 more", "signal[.]art", "Same registrar", "5 Oct 2026", "Exact names only."]) expect(text()).toContain(words);
        expect(loadWatchlist().map((w) => w.target)).toEqual(["signal.org"]);
    });
    it("shows a partial answer with a warning, and does not save it", async () => {
        answer(found({ completeness: "incomplete", completeness_note: "Did not complete." }));
        mount(CTWatch);
        await ask("signal.org");
        expect(document.querySelector("[role=alert]").textContent).toContain("Did not complete.");
        expect(text()).toContain("signal-login[.]example");
        expect(loadWatchlist()).toEqual([]);
    });
    it("never turns an unfinished search into an all-clear", async () => {
        answer(found({ completeness: "incomplete", items: [], sites: 0, counts: { investigate: 0, inactive: 0, owned: 0, official: 0 } }));
        mount(CTWatch);
        await ask("signal.org");
        expect(document.querySelector("h1").textContent).toBe("The search did not finish");
        expect(text()).toContain("not an all-clear");
    });
    it("marks what is new since the saved check, and forgets a name on request", async () => {
        saveWatchlist([{ target: "signal.org", lastChecked: "2026-12-01T00:00:00Z", investigate: 0, seen: [] }]);
        answer(found());
        mount(CTWatch);
        act(() => button("signal.org").click());
        await settle();
        expect(text()).toContain("New since last check");
        act(() => button("Check another name").click());
        act(() => document.querySelector("[aria-label^='Remove signal.org']").click());
        expect(loadWatchlist()).toEqual([]);
    });
});

describe("Breach Monitor", () => {
    it("lists each breach with what leaked, as plain text", async () => {
        answer({ email: "a@b.example", clean: false, count: 2, breaches: [
            { Name: "Shop", Title: "Shop", Domain: "shop.example", BreachDate: "2024-06-01", PwnCount: 1234567, Description: "Lost <a href='x'>data</a><img src=x onerror=alert(1)>", DataClasses: ["Email addresses", "Passwords"], IsVerified: false },
            { Name: "Vague", Title: "Vague", BreachDate: "Unknown", PwnCount: 0, Description: "", DataClasses: ["Email addresses"], IsVerified: true }] });
        mount(BreachMonitor);
        await ask("a@b.example");
        for (const words of ["Listed in 2 known breaches", "1 of them included passwords", "1 Jun 2024. 1,234,567 accounts.", "Unverified", "Lost data", "shop.example", "Date unknown. Size unknown.", "1 without a date"]) expect(text()).toContain(words);
        expect(document.querySelectorAll("img")).toHaveLength(0);
    });
    it("does not send a bad address, and does not read an error as clean", async () => {
        answer({ detail: "Not Found" }, 404);
        mount(BreachMonitor);
        await ask("not-an-email");
        expect(fetch).not.toHaveBeenCalled();
        await ask("a@b.example");
        expect(document.querySelector("[role=alert]").textContent).toContain("Not Found");
        expect(text()).not.toContain("Not listed");
    });
    it("says what a clean answer means", async () => {
        answer({ email: "a@b.example", clean: true, count: 0, breaches: [] });
        mount(BreachMonitor);
        await ask("a@b.example");
        expect(text()).toContain("Not listed in any known breach");
        expect(text()).toContain("nobody has reported");
    });
});
