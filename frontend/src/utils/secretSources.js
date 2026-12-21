// Where the Secret Scanner gets its text. Only public GitHub files are fetched;
// nothing the user pastes or picks ever leaves the browser.
import { MAX_TEXT, crc32Base62 } from "./secretScan";

export const MAX_FILES = 1000;
export const MAX_REPO_FILES = 400;

const SKIP_DIR = /(?:^|\/)(?:node_modules|\.git|vendor|dist|build|\.venv|venv|__pycache__|\.next|coverage|target)\//;
const SKIP_EXT = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp|svg|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|war|exe|dll|so|dylib|bin|class|pyc|o|a|wasm|woff2?|ttf|otf|eot|mp[34]|mov|avi|webm|wav|ogg|psd|sqlite|db|parquet|map)$/i;
const LOCKFILE = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum)$/;
const LIKELY = /(?:^|\/)\.?(?:env|npmrc|pypirc|netrc|pgpass|htpasswd|credentials|id_rsa|id_ed25519|secrets?|config|settings)|\.(?:env|pem|key|ppk|tfvars|ya?ml|json|toml|ini|cfg|conf|properties|sh|ps1|sql|ipynb)$/i;

export function isScannable(path, size) {
    const p = path.replace(/\\/g, "/");
    return size > 0 && size <= MAX_TEXT && !SKIP_DIR.test(p) && !SKIP_EXT.test(p) && !LOCKFILE.test(p);
}

/** Read a public repository's current files straight from GitHub, settings files first. */
export async function loadRepoFiles(repo, { fetchFn = fetch, maxFiles = MAX_REPO_FILES } = {}) {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`);
    if (!res.ok) {
        if (res.status === 404) throw new Error("No public repository found there. Private repositories cannot be read, so choose the folder on your computer instead.");
        if (res.status === 429 || (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) throw new Error("GitHub's hourly limit for anonymous requests was reached. Choose the folder on your computer, or try again later.");
        throw new Error(`GitHub did not return the file list (HTTP ${res.status}).`);
    }
    const data = await res.json();
    const all = data.tree.filter((t) => t.type === "blob" && isScannable(t.path, t.size));
    const picked = all.map((t, i) => [LIKELY.test(t.path) ? 0 : 1, i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, maxFiles).map((x) => x[2]);
    const files = [];
    for (let i = 0; i < picked.length; i += 20) {
        const batch = await Promise.all(picked.slice(i, i + 20).map(async (t) => {
            const r = await fetchFn(`https://raw.githubusercontent.com/${repo}/HEAD/${t.path.split("/").map(encodeURIComponent).join("/")}`);
            return r.ok ? { name: t.path, text: await r.text() } : null;
        }));
        files.push(...batch.filter(Boolean));
    }
    return { files, skipped: all.length - files.length, partial: Boolean(data.truncated) };
}

/** Files chosen on this computer; read by the browser, never uploaded. */
export async function readLocalFiles(list) {
    const all = [...list].map((f) => ({ f, name: f.webkitRelativePath || f.name }));
    const ok = all.filter(({ f, name }) => isScannable(name, f.size));
    const files = await Promise.all(ok.slice(0, MAX_FILES).map(async ({ f, name }) => ({ name, text: await f.text() })));
    return { files, skipped: all.length - files.length };
}

export function summarise(findings) {
    const n = (s) => findings.filter((f) => f.severity === s).length;
    const word = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
    if (n("high")) return { label: `${word(n("high"), "exposed secret")} to revoke now`, tone: "red" };
    if (n("medium")) return { label: `${word(n("medium"), "likely secret")} to check`, tone: "amber" };
    if (findings.length) return { label: "Only minor findings", tone: "muted" };
    return { label: "No known secrets found", tone: "muted" };
}

/** One entry per kind of secret, most serious first; secrets repeated across files stay as separate places. */
export function groupFindings(findings) {
    const order = { high: 0, medium: 1, low: 2 };
    const groups = new Map();
    for (const f of findings) {
        const key = `${f.rule}|${f.severity}`;
        if (!groups.has(key)) groups.set(key, { key, name: f.name, severity: f.severity, revoke: f.revoke, note: f.note, places: [] });
        groups.get(key).places.push(f);
    }
    return [...groups.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.places.length - a.places.length);
}

/** Made-up credentials, built at run time so no realistic token sits in the source. */
export function exampleText() {
    const body = "Zk3Qw8Er5Ty1Ui7Op2As9Df4Gh6Jk0";
    return [
        "# .env (every value here is made up)",
        `GITHUB_TOKEN=${"gh"}p_${body}${crc32Base62(body)}`,
        "DATABASE_URL=postgres://app:Tr4ins-and-T1ckets@db.example-shop.test/orders",
        "SMTP_PASSWORD=BlueKettle77!",
        "LOG_LEVEL=info",
        "API_KEY=${API_KEY}",
        "",
    ].join("\n");
}
