// Reads what another app shared to Sentinel. The phone app's worker (pwa/worker.js)
// put it aside on this device; it is deleted here as soon as it has been read.

import { SCAN_TYPES } from "../hooks/useAnalysis";
import { fileScanType } from "./helpers";

const SHARED = "sentinel-shared";
export const MAX_FILE = 10 * 1024 * 1024; // the server's own limit

const EXTENSION = {
    "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/bmp": "bmp", "application/pdf": "pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
    "application/vnd.ms-word.document.macroenabled.12": "docm",
    "application/vnd.android.package-archive": "apk",
};

/** Some apps share a file without an ending. The type then says what it is. */
export function named(file) {
    const end = EXTENSION[file.type.toLowerCase()];
    if (!end || /\.[a-z0-9]{2,5}$/i.test(file.name)) return file;
    return new File([file], `${file.name || "shared"}.${end}`, { type: file.type });
}

/** An Android app, which must never be opened to find out what it is. */
export const isAndroidApp = (file) => /\.(apk|apks|apkm|xapk|aab)$/i.test(file.name) || file.type === "application/vnd.android.package-archive";

/** The parts of a share as one message. Phones often put the link into `text`, and the title repeats it. */
export function sharedText({ title = "", text = "", url = "" }) {
    const parts = [text.trim(), url.trim()].filter(Boolean);
    const words = parts.length === 2 && parts[0].includes(parts[1]) ? parts[0] : parts.join("\n");
    return words || title.trim();
}

/** How a file is checked, or why it cannot be: { file, type }, { app } or { problem }. */
export function fileCheck(given) {
    const file = named(given);
    if (isAndroidApp(file)) return { app: file.name };
    if (file.size > MAX_FILE) return { problem: "This file is larger than 10 MB, the most Sentinel can read." };
    return { file, type: fileScanType(file.name) };
}

/** Sentinel opened from its own icon or from the share menu, not in a browser tab. */
export const inApp = () => Boolean(window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone);

/** null when nothing was shared, else { text } or { file, more }, or { failed: true }. */
export async function takeShared() {
    const address = new URL(window.location.href);
    const how = address.searchParams.get("shared");
    if (!how) return null;
    address.searchParams.delete("shared");
    window.history.replaceState(window.history.state, "", address.pathname + address.search + address.hash);
    try {
        const box = await caches.open(SHARED);
        const note = how === "1" && await (await box.match("/shared/note"))?.json();
        const file = note?.file && await (await box.match("/shared/file"))?.blob();
        await caches.delete(SHARED);
        if (file) return { file: new File([file], note.file.name, { type: note.file.type }), more: note.files - 1 };
        const text = note ? sharedText(note) : "";
        return text ? { text, type: SCAN_TYPES.MESSAGE } : { failed: true };
    } catch {
        return { failed: true };
    }
}
