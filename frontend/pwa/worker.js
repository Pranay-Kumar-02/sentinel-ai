// The part of the phone app that works without a page open: it receives what other
// apps share, and keeps the pages needed to open without a connection. vite.config.js
// fills in VERSION and FILES and serves this file as /sw.js.

const VERSION = "__VERSION__";
// eslint-disable-next-line no-undef
const FILES = __FILES__;
const PAGES = `sentinel-pages-${VERSION}`;
const SHARED = "sentinel-shared"; // also in src/utils/shared.js
const PATIENCE = 4000; // ms to wait for a slow network before opening the kept page
const LARGEST = 1_000_000; // bytes; the pictures of the Earth are not worth the space

self.addEventListener("install", (event) => {
    event.waitUntil(caches.open(PAGES).then((kept) => kept.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => n.startsWith("sentinel-pages-") && n !== PAGES).map((n) => caches.delete(n)));
        await self.clients.claim();
    })());
});

/** Keeps the shared text and files on this device until the page has read them. */
async function receive(request) {
    try {
        const form = await request.formData();
        const files = form.getAll("file").filter((f) => typeof f !== "string" && f.size > 0);
        const text = (name) => String(form.get(name) ?? "");
        await caches.delete(SHARED);
        const box = await caches.open(SHARED);
        // One file is checked at a time. The others are only counted.
        const [file] = files;
        if (file) await box.put("/shared/file", new Response(file));
        await box.put("/shared/note", Response.json({
            title: text("title"), text: text("text"), url: text("url"),
            file: file ? { name: file.name, type: file.type } : null, files: files.length,
        }));
        return Response.redirect("/easy?shared=1", 303);
    } catch {
        return Response.redirect("/easy?shared=failed", 303);
    }
}

/** The newest page when the network answers in time, else the one kept on the phone. */
async function open(request) {
    const kept = async () => (await caches.open(PAGES)).match("/");
    const slow = new Promise((resolve) => { setTimeout(resolve, PATIENCE); }).then(kept);
    const fresh = fetch(request);
    try {
        return await Promise.race([fresh, slow.then((page) => page ?? fresh)]);
    } catch {
        return (await kept()) ?? Response.error();
    }
}

/** Files under /assets/ never change under the same name, so a kept copy is always right. */
async function asset(request) {
    const box = await caches.open(PAGES);
    const kept = await box.match(request, { ignoreVary: true });
    if (kept) return kept;
    const res = await fetch(request);
    if (res.ok && Number(res.headers.get("content-length") ?? 0) < LARGEST) {
        const copy = res.clone();
        await box.put(request, copy).catch(() => {}); // a full phone must not stop the page
    }
    return res;
}

self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return; // checks always go to the server
    if (request.method === "POST" && url.pathname === "/share") event.respondWith(receive(request));
    else if (request.method !== "GET") return;
    else if (request.mode === "navigate") event.respondWith(open(request));
    else if (url.pathname.startsWith("/assets/")) event.respondWith(asset(request));
});
