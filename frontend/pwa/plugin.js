// Writes /sw.js with the list of files the phone app needs to open without a connection.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Pages that are useful offline, and the ones the app opens on.
const OFFLINE = ["EasyCheck", "PhoneApp", "Privacy", "History", "Settings", "Learn", "IncidentClock", "Workspace/SecretScanner"];
const OBJECTS = ["app", "easy", "history", "settings", "learn", "incident", "secrets", "shield"];
const PUBLIC = ["", "favicon.svg", "manifest.webmanifest", "icons/icon-192.png"];

/** Every file that opening these chunks loads at once, with their styles. Lazy parts are left out. */
export function filesFor(bundle, starts) {
    const found = new Set();
    const add = (name) => {
        const item = bundle[name];
        if (!item || found.has(name)) return;
        found.add(name);
        if (item.type !== "chunk") return;
        item.imports.forEach(add);
        item.viteMetadata?.importedCss.forEach((f) => found.add(f));
    };
    starts.forEach(add);
    return [...found];
}

export function phoneApp() {
    return {
        name: "phone-app",
        apply: "build",
        enforce: "post",
        generateBundle(_, bundle) {
            const items = Object.values(bundle);
            const starts = items.filter((c) => c.type === "chunk" && (c.isEntry || OFFLINE.some((p) => c.facadeModuleId?.replaceAll("\\", "/").includes(`/pages/${p}`)))).map((c) => c.fileName);
            const missing = OFFLINE.filter((p) => !items.some((c) => c.facadeModuleId?.replaceAll("\\", "/").includes(`/pages/${p}`)));
            if (missing.length) this.error(`The phone app keeps pages that no longer exist: ${missing.join(", ")}`);
            const extra = items.map((c) => c.fileName).filter((f) => /(archivo-latin-standard-normal|b612-latin-400-normal|b612-latin-700-normal|b612-mono-latin-400-normal)-[^/]*\.woff2$/.test(f) || OBJECTS.some((o) => new RegExp(`/${o}-[^/]*\\.webp$`).test(f)));
            const files = [...PUBLIC, ...new Set([...filesFor(bundle, starts), ...extra])].map((f) => `/${f}`);
            const source = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
            // The names carry the contents of the files; the worker's own text is added so that a change to it counts too.
            const version = createHash("sha256").update(files.join() + source + Object.keys(bundle).sort().join()).digest("hex").slice(0, 12);
            this.emitFile({ type: "asset", fileName: "sw.js", source: source.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(files)) });
        },
    };
}
