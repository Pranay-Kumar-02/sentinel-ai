// @vitest-environment happy-dom
// What other apps share: read once, deleted at once, and never guessed at.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { filesFor } from "../../pwa/plugin.js";
import { phoneKind } from "./install";
import { fileCheck, isAndroidApp, MAX_FILE, named, sharedText, takeShared } from "./shared";

/** The Cache API in memory, enough for the worker and the page. */
function store() {
    const boxes = new Map();
    const key = (k) => (typeof k === "string" ? k : new URL(k.url).pathname);
    return {
        boxes,
        async open(name) {
            if (!boxes.has(name)) boxes.set(name, new Map());
            const box = boxes.get(name);
            return {
                match: async (k) => box.get(key(k))?.clone(),
                put: async (k, v) => { box.set(key(k), v); },
                addAll: async (list) => { for (const k of list) box.set(k, new Response(`kept ${k}`)); },
            };
        },
        async delete(name) { return boxes.delete(name); },
        async keys() { return [...boxes.keys()]; },
    };
}

/** The real worker file, run in a sandbox. */
function worker(caches, fetch) {
    const on = {};
    const code = readFileSync("pwa/worker.js", "utf8").replace("__VERSION__", "new").replace("__FILES__", '["/", "/assets/a.js"]');
    const res = Object.assign(function R(...a) { return new Response(...a); }, { json: (x) => Response.json(x), redirect: (to, status) => ({ to, status }), error: () => "no page" });
    vm.runInNewContext(code, { self: { location: { origin: "https://s.example" }, clients: { claim: async () => {} }, addEventListener: (n, f) => { on[n] = f; } }, caches, fetch, Response: res, URL, String, Promise, setTimeout, Number });
    return {
        run: async (name) => { let job; on[name]({ waitUntil: (p) => { job = p; } }); await job; },
        ask: async (request) => { let answer = "left alone"; on.fetch({ request, respondWith: (p) => { answer = p; } }); return answer; },
    };
}
const post = (path, form) => ({ method: "POST", url: `https://s.example${path}`, mode: "navigate", formData: async () => form });
const page = (path) => ({ method: "GET", url: `https://s.example${path}`, mode: "navigate" });

beforeEach(() => { vi.stubGlobal("caches", store()); window.history.replaceState(null, "", "/easy"); });
afterEach(() => vi.unstubAllGlobals());

async function share(fields, files = []) {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    files.forEach((f) => form.append("file", f));
    const answer = await worker(caches).ask(post("/share", form));
    expect(answer.status).toBe(303);
    window.history.replaceState(null, "", answer.to);
    return takeShared();
}

it("hands a shared message to the page once, then forgets it", async () => {
    expect(await share({ title: "", text: "Pay now", url: "" })).toMatchObject({ text: "Pay now" });
    expect(window.location.search).toBe("");
    expect(await caches.keys()).toEqual([]);
    expect(await takeShared()).toBeNull();
});

it("hands over the first file with its name and says how many more there were", async () => {
    const got = await share({ title: "x" }, [new File(["one"], "a.png", { type: "image/png" }), new File(["two"], "b.png", { type: "image/png" })]);
    expect([got.file.name, got.file.type, await got.file.text(), got.more]).toEqual(["a.png", "image/png", "one", 1]);
});

it("says so when nothing usable arrived", async () => {
    expect(await share({ title: " ", text: "", url: "" })).toEqual({ failed: true });
    window.history.replaceState(null, "", "/easy?shared=failed");
    expect(await takeShared()).toEqual({ failed: true });
});

it("joins text and link without repeating either", () => {
    expect(sharedText({ text: "Look https://a.example", url: "https://a.example" })).toBe("Look https://a.example");
    expect(sharedText({ title: "News", text: "Look", url: "https://a.example" })).toBe("Look\nhttps://a.example");
    expect(sharedText({ title: "Only a title" })).toBe("Only a title");
});

it("knows what to do with each kind of file", () => {
    const file = (name, type = "") => new File(["x"], name, { type });
    expect(named(file("image", "image/jpeg")).name).toBe("image.jpg");
    expect(named(file("bill.pdf", "application/pdf")).name).toBe("bill.pdf");
    expect(fileCheck(file("bill.pdf")).type).toBe("pdf");
    expect(fileCheck(file("letter.docm")).type).toBe("docx");
    expect(fileCheck(file("shot", "image/png")).type).toBe("screenshot");
    for (const f of [file("Challan.APK"), file("Invitation.pdf.apk"), file("x", "application/vnd.android.package-archive")]) expect(fileCheck(f).app).toBeTruthy();
    expect(isAndroidApp(file("apk-guide.pdf"))).toBe(false);
    const big = file("big.png"); Object.defineProperty(big, "size", { value: MAX_FILE + 1 });
    expect(fileCheck(big).problem).toMatch(/10 MB/);
});

it("opens the kept page without a connection and never touches a check", async () => {
    const lost = () => Promise.reject(new TypeError("offline"));
    const w = worker(caches, lost);
    await w.run("install");
    expect(await (await w.ask(page("/easy"))).text()).toBe("kept /");
    expect(await (await w.ask({ method: "GET", url: "https://s.example/assets/a.js", mode: "cors" })).text()).toBe("kept /assets/a.js");
    expect(await w.ask({ method: "POST", url: "https://api.example/fullscan" })).toBe("left alone");
    expect(await w.ask({ method: "GET", url: "https://s.example/api/health", mode: "cors" })).toBe("left alone");
    expect(await w.ask({ method: "POST", url: "https://s.example/other" })).toBe("left alone");
});

it("prefers the newest page, and drops only its own old copies", async () => {
    await caches.open("sentinel-pages-old"); await caches.open("someone-else");
    const w = worker(caches, async () => new Response("newest"));
    await w.run("install"); await w.run("activate");
    expect(await (await w.ask(page("/"))).text()).toBe("newest");
    expect((await caches.keys()).sort()).toEqual(["sentinel-pages-new", "someone-else"]);
});

it("keeps small files it meets, not large pictures", async () => {
    const answer = (size) => async () => new Response("x", { headers: { "content-length": String(size) } });
    const asset = (n) => ({ method: "GET", url: `https://s.example/assets/${n}`, mode: "cors" });
    await worker(caches, answer(5000)).ask(asset("small.js"));
    await worker(caches, answer(3_000_000)).ask(asset("earth.webp"));
    expect([...caches.boxes.get("sentinel-pages-new").keys()]).toEqual(["/assets/small.js"]);
});

it("lists what a page loads at once, with its styles and without its lazy parts", () => {
    const chunk = (imports, css = [], dynamicImports = []) => ({ type: "chunk", imports, dynamicImports, viteMetadata: { importedCss: new Set(css) } });
    const bundle = { "a.js": chunk(["b.js"], ["a.css"], ["lazy.js"]), "b.js": chunk(["a.js"]), "lazy.js": chunk([]) };
    expect(filesFor(bundle, ["a.js"]).sort()).toEqual(["a.css", "a.js", "b.js"]);
});

it("tells an iPad from a Mac", () => {
    expect(phoneKind({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19)" })).toBe("iphone");
    expect(phoneKind({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 })).toBe("iphone");
    expect(phoneKind({ userAgent: "Mozilla/5.0 (Linux; Android 16)", maxTouchPoints: 5 })).toBe("android");
});

it("names files that exist, and only kinds the check can handle", () => {
    const at = (p) => `public${p}`;
    const m = JSON.parse(readFileSync(at("/manifest.webmanifest"), "utf8"));
    [...m.icons, ...m.screenshots].forEach((i) => {
        const b = readFileSync(at(i.src));
        if (i.type === "image/png") expect(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`).toBe(i.sizes);
    });
    m.share_target.params.files[0].accept.filter((a) => a.startsWith(".")).forEach((end) => {
        const got = fileCheck(new File(["x"], `x${end}`));
        expect(got.app ?? ["pdf", "docx"].includes(got.type)).toBeTruthy();
    });
});
