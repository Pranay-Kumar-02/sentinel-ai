// Helpers for the Workflow Audit page (backend: POST /workflow/audit, core/wfaudit.py).

export const MAX_FILES = 50;
export const MAX_FILE_BYTES = 512 * 1024;
export const MAX_TOTAL_BYTES = 1024 * 1024;

export const VERDICT_META = {
    HIGH_RISK: { label: "Serious problems found", tone: "red" },
    NEEDS_WORK: { label: "Worth fixing", tone: "amber" },
    NO_SERIOUS_ISSUES_FOUND: { label: "No serious problems found", tone: "muted" },
    NOT_CHECKED: { label: "Nothing could be checked", tone: "muted" },
};

export const EXAMPLE_WORKFLOW = `name: Greet
on:
  issue_comment:
    types: [created]
jobs:
  reply:
    runs-on: ubuntu-latest
    steps:
      - uses: some-org/setup-tool@v2
      - run: echo "Comment was \${{ github.event.comment.body }}"
        env:
          TOKEN: \${{ secrets.DEPLOY_TOKEN }}
`;

/** "owner/repo" from a name or github.com link, or null. */
export function parseRepo(input) {
    const text = String(input ?? "").trim()
        .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "")
        .replace(/^git@github\.com:/i, "");
    const [owner, name] = text.split(/[/?#]/);
    const repo = name?.replace(/\.git$/i, "");
    const valid = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner ?? "")
        && /^[A-Za-z0-9._-]{1,100}$/.test(repo ?? "") && !/^\.+$/.test(repo);
    return valid ? `${owner}/${repo}` : null;
}

export function isWorkflowFile(name) {
    return /\.ya?ml$/i.test(name ?? "");
}

function githubError(status, remaining) {
    if (status === 404) return "No public workflows found there. Check the name; private repositories cannot be read, so paste or upload those files.";
    if (status === 429 || (status === 403 && remaining === "0")) return "GitHub's hourly limit for anonymous requests was reached. Paste or upload the files, or try again later.";
    return `GitHub did not return the files (HTTP ${status}).`;
}

/** Read a public repository's workflow files straight from GitHub, in the browser. */
export async function loadRepoWorkflows(repo, fetchFn = fetch) {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/contents/.github/workflows`);
    if (!res.ok) throw new Error(githubError(res.status, res.headers?.get("x-ratelimit-remaining")));
    const listing = await res.json();
    const all = (Array.isArray(listing) ? listing : []).filter((f) => f.type === "file" && isWorkflowFile(f.name));
    if (!all.length) throw new Error("That repository has no workflow files.");
    const picked = [];
    let total = 0;
    for (const f of all) {
        if (picked.length >= MAX_FILES || f.size > MAX_FILE_BYTES || total + f.size > MAX_TOTAL_BYTES) continue;
        if (!String(f.download_url).startsWith("https://raw.githubusercontent.com/")) continue;
        total += f.size;
        picked.push(f);
    }
    const files = await Promise.all(picked.map(async (f) => {
        const r = await fetchFn(f.download_url);
        if (!r.ok) throw new Error(githubError(r.status));
        return { name: f.name, content: await r.text() };
    }));
    return { files, skipped: all.length - files.length };
}

/** "ci.yml line 12" for one location. */
export function locationLabel(loc) {
    return `${loc.file} line ${loc.line}`;
}

const RANK = { high: 0, medium: 1, low: 2 };
const PER_FINDING = 5;

/** [{ name, rows: [{ line, text, hits: [n], severity } | { gap }] }] for the files that have findings. */
export function excerpts(files, findings) {
    const byFile = new Map();
    findings.forEach((f, i) => {
        for (const l of f.evidence.locations.slice(0, PER_FINDING)) {
            const lines = byFile.get(l.file) ?? byFile.set(l.file, new Map()).get(l.file);
            const hit = lines.get(l.line) ?? { hits: [], severity: f.severity, code: l.code };
            if (!hit.hits.includes(i + 1)) hit.hits.push(i + 1);
            if (RANK[f.severity] < RANK[hit.severity]) hit.severity = f.severity;
            lines.set(l.line, hit);
        }
    });
    return [...byFile].map(([name, lines]) => {
        const source = files.find((f) => f.name === name)?.content.split(/\r?\n/);
        const wanted = new Set([...lines.keys()].flatMap((n) => (source ? [n - 1, n, n + 1] : [n])).filter((n) => n >= 1 && (!source || n <= source.length)));
        const rows = [];
        let last = 0;
        for (const n of [...wanted].sort((a, b) => a - b)) {
            if (n > last + 1 && rows.length) rows.push({ gap: true, line: `gap${n}` });
            rows.push({ line: n, text: source?.[n - 1] ?? lines.get(n).code, ...lines.get(n) });
            last = n;
        }
        return { name, rows };
    });
}
