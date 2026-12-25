// Putting Sentinel on the home screen. The browser says when it can be installed;
// that moment comes once and early, so it is kept here for the page that offers it.

import { inApp } from "./shared";

let offer = null;
let installed = false;
const listeners = new Set();
const tell = () => listeners.forEach((fn) => fn());

export function watchInstall() {
    installed = inApp();
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; tell(); });
    window.addEventListener("appinstalled", () => { offer = null; installed = true; tell(); });
    // The worker is part of a real build only, so that development never sees kept files.
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
        window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
    }
}

export function subscribeInstall(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** "installed", "ready" when the browser offers it, or "by hand". */
export const installState = () => (installed ? "installed" : offer ? "ready" : "by hand");

/** Asks the browser to show its own question. It can be asked once. */
export async function install() {
    const asked = offer;
    offer = null;
    try {
        await asked?.prompt();
    } finally {
        tell();
    }
}

/** An iPad calls itself a Mac, but a Mac has no touch screen. */
export function phoneKind({ userAgent = "", maxTouchPoints = 0 } = window.navigator) {
    if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) return "iphone";
    return "android";
}
