// Score the Secret Scanner on Samsung/CredData, next to Yelp detect-secrets.
//
//   cd backend  && python -m eval.collect_creddata     (once)
//   cd frontend && node eval/secretScan.eval.mjs dev|heldout [output-name]
//
// Reports counts only: no secret, file or repository is ever printed or saved.
// A repository's hash decides dev or held-out.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { scanText } from "../src/utils/secretScan.js";

const here = dirname(fileURLToPath(import.meta.url));
const CACHE = join(here, "../../backend/eval/.cache/creddata");
const DOCS = join(here, "../../docs/eval");
const BASELINE = "1.5.0";
const NOW = Date.UTC(2026, 11, 22); // fixed, so token expiry does not change the score

// CredData also labels identifiers that are not credentials on their own; they are not scored.
const NOT_CREDENTIALS = new Set(["UUID", "Nonce", "Salt", "AWS S3 Bucket", "Firebase Domain", "Tencent WeChat API App ID", "Product Activation Key"]);
const GROUPS = {
    "Private keys": /Private Key|PuTTY/,
    "Known token formats": /^AWS (?:Identifier|Multi)|JSON Web Token|Slack|Google|Github|Anthropic|Stripe|Postman|Perplexity|Grafana (?:Prov|Serv)|MailGun|Azure Access/,
    "Authorization headers and addresses": /Authorization|URL Credentials/,
    Passwords: /Password/,
    "Keys, tokens and secrets": /./,
};
const groupOf = (cat) => Object.keys(GROUPS).find((g) => cat.split(":").some((c) => GROUPS[g].test(c)));

function wilson(k, n, z = 1.96) {
    const p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
    return [(c - s) / d, (c + s) / d];
}
const rate = (k, n) => (n ? { k, n, rate: +(k / n).toFixed(4), ci95: wilson(k, n).map((x) => +x.toFixed(4)) } : { k, n, rate: null });

export async function baseline(entries, split) {
    const out = join(CACHE, `detect-secrets-${split}.json`);
    if (!existsSync(out)) {
        const parts = Array.from({ length: 8 }, (_, i) => entries.filter((_, j) => j % 8 === i));
        const lines = {};
        await Promise.all(parts.map(async (part) => {
            for (let i = 0; i < part.length; i += 100) { // short command lines for Windows
                const { stdout } = await promisify(execFile)("uvx", [`detect-secrets@${BASELINE}`, "scan", "--no-verify", "--all-files", ...part.slice(i, i + 100).map((e) => e.file)],
                    { cwd: join(CACHE, "files"), maxBuffer: 1 << 28 });
                for (const [f, hits] of Object.entries(JSON.parse(stdout).results)) lines[f] = [...new Set(hits.map((h) => h.line_number))];
            }
        }));
        writeFileSync(out, JSON.stringify(lines));
    }
    return JSON.parse(readFileSync(out, "utf8"));
}

function score(entries, linesFor) {
    const found = {}, total = {};
    let falseHits = 0, negatives = 0, unlabelled = 0, trueHits = 0;
    for (const e of entries) {
        const hits = linesFor(e);
        const labelled = new Set();
        const good = new Set();
        const bad = new Set();
        const seen = new Set();
        for (const l of e.labels) {
            const from = +l.LineStart, to = +l.LineEnd;
            for (let n = from; n <= Math.min(to, from + 200); n++) labelled.add(n);
            if (l.GroundTruth === "T" && !l.Category.split(":").every((c) => NOT_CREDENTIALS.has(c))) {
                const g = groupOf(l.Category);
                const key = `${from}|${g}`;
                if (seen.has(key)) continue; // several labels on one line count once per group
                seen.add(key);
                good.add(from);
                total[g] = (total[g] ?? 0) + 1;
                if ([...hits].some((h) => h >= from && h <= to)) found[g] = (found[g] ?? 0) + 1;
            } else if (l.GroundTruth === "F") bad.add(from);
        }
        for (const n of good) { bad.delete(n); if (hits.has(n)) trueHits++; }
        for (const l of e.labels) if (l.GroundTruth !== "F") bad.delete(+l.LineStart);
        negatives += bad.size;
        for (const n of bad) if (hits.has(n)) falseHits++;
        for (const h of hits) if (!labelled.has(h)) unlabelled++;
    }
    const groups = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, rate(found[g] ?? 0, total[g] ?? 0)]));
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    return { recall: rate(sum(found), sum(total)), groups, false_alarms: rate(falseHits, negatives), precision: rate(trueHits, trueHits + falseHits), unlabelled_lines_flagged: unlabelled };
}

export function loadSplit(split) {
    const half = (repo) => (createHash("sha256").update(repo).digest()[0] % 2 === 0 ? "dev" : "heldout");
    return JSON.parse(readFileSync(join(CACHE, "index.json"), "utf8")).filter((e) => half(e.repo) === split)
        .filter((e) => { // antivirus may remove a sample at any moment, so read now and skip what is gone
            try { readEntry(e); return true; } catch { return false; }
        });
}
export function readEntry(e) {
    e.text ??= new TextDecoder().decode(readFileSync(join(CACHE, "files", e.file))).replace(/\r\n?/g, "\n");
    return e.text;
}
export { NOW, NOT_CREDENTIALS, groupOf };

const pct = (r) => (r.rate === null ? "n/a" : `${(r.rate * 100).toFixed(1)}% (${r.k}/${r.n}; ${r.ci95.map((x) => (x * 100).toFixed(1)).join("–")}%)`);

async function main([split = "dev", name, title = "Secret Scanner on CredData"]) {
    const entries = loadSplit(split);
    const started = performance.now();
    const mine = new Map();
    const strong = new Map();
    let bytes = 0;
    for (const e of entries) {
        const text = readEntry(e);
        bytes += text.length;
        const fs = scanText(text, e.name, NOW);
        mine.set(e.file, new Set(fs.map((f) => f.line)));
        strong.set(e.file, new Set(fs.filter((f) => f.severity !== "low").map((f) => f.line)));
    }
    const seconds = (performance.now() - started) / 1000;
    const base = await baseline(entries, split);
    const listed = JSON.parse(readFileSync(join(CACHE, "index.json"), "utf8")).length;
    const missing = listed - loadSplit("dev").length - loadSplit("heldout").length;
    const result = {
        split, files_removed_by_antivirus_both_splits: missing, dataset: "Samsung/CredData 69d7ecaf (Apache-2.0), up to 20 files per repository",
        files: entries.length, repositories: new Set(entries.map((e) => e.repo)).size, megabytes: +(bytes / 1e6).toFixed(1), scan_seconds: +seconds.toFixed(1),
        sentinel: score(entries, (e) => mine.get(e.file)),
        sentinel_medium_and_high: score(entries, (e) => strong.get(e.file)),
        detect_secrets: { version: BASELINE, ...score(entries, (e) => new Set(base[e.file] ?? [])) },
    };
    const cols = [["Sentinel, all findings", result.sentinel], ["Sentinel, medium and high", result.sentinel_medium_and_high], [`detect-secrets ${BASELINE}`, result.detect_secrets]];
    const row = (label, get) => `| ${label} | ${cols.map(([, r]) => pct(get(r))).join(" | ")} |`;
    const md = [`# ${title}`, "", `Split: **${split}**. ${result.files} files from ${result.repositories} public repositories (${result.megabytes} MB, scanned in ${result.scan_seconds} s). Brackets: count, then 95% interval.`, "",
        `| | ${cols.map(([c]) => c).join(" | ")} |`, "|---|---|---|---|",
        row("**Real credentials found**", (r) => r.recall), ...Object.keys(GROUPS).map((g) => row(g, (r) => r.groups[g])),
        row("**False alarms** (lines labelled not a credential)", (r) => r.false_alarms), row("**Precision** on labelled lines", (r) => r.precision),
        `| Other lines flagged (no label) | ${cols.map(([, r]) => r.unlabelled_lines_flagged).join(" | ")} |`, "",
        "- CredData counts test and sample credentials as real, so many hits here are not live secrets.",
        "- Its candidate lines were gathered with other scanners, so credentials every tool missed are not counted, and the negatives are harder than ordinary code.",
        "- Labels that are not credentials alone (UUID, nonce, salt, bucket and domain names) are not scored. Lines labelled uncertain are left out.",
        `- ${result.files_removed_by_antivirus_both_splits} of the sampled files (both splits) were removed by Windows Defender and are not scored.`,
        "- Intervals treat lines as independent; lines cluster within repositories, so real uncertainty is larger.", ""].join("\n");
    console.log(md);
    if (name) {
        writeFileSync(join(DOCS, `${name}.json`), JSON.stringify(result, null, 2));
        writeFileSync(join(DOCS, `${name}.md`), md);
    }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
