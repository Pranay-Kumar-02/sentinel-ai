import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_FINDINGS, crc32Base62, mask, redact, scanText } from "./secretScan";
import { RULES } from "./secretRules";
import { exampleText, groupFindings, isScannable, loadRepoFiles, summarise } from "./secretSources";

// Every credential here is built while the test runs, so no realistic token sits in the repository.
const chars = "aB3dE5fG7hJ9kL1mN2pQ4rS6tU8vW0xY";
const rand = (n, set = chars) => Array.from({ length: n }, (_, i) => set[(i * 7 + (i >> 3)) % set.length]).join("");
const github = (prefix = "ghp_") => { const body = rand(30); return prefix + body + crc32Base62(body); };
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (claims) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.${rand(43)}`;
const NOW = Date.UTC(2026, 11, 22);
const scan = (text, file = "app.env") => scanText(text, file, NOW);
const top = (text, file) => { const f = scan(text, file)[0]; return f && [f.rule, f.severity]; };

afterEach(() => vi.unstubAllGlobals());

describe("known formats", () => {
    it.each([
        ["github-token", github()], ["npm", github("npm_")], ["stripe-live", `sk_live_${rand(24)}`],
        ["anthropic", `sk-ant-api03-${rand(93)}AA`], ["openai", `sk-proj-${rand(74)}T3BlbkFJ${rand(74)}`],
        ["slack-token", `xoxb-${"1234509876"}-${"9876501234"}-${rand(24)}`], ["gitlab-token", `glpat-${rand(20)}`],
        ["aws-access-key", `AKIA${rand(16, "Q7RT2ZXC4VBN6MKJ")}`], ["sendgrid", `SG.${rand(22)}.${rand(43)}`],
        ["github-app-token", `ghs_123456_${jwt({ iss: "123456" })}`],
    ])("%s is high", (rule, token) => {
        expect(top(`value = "${token}"`, "main.js")).toEqual([rule, "high"]);
    });
    it("lowers a token whose checksum is wrong, but still reports it", () => {
        const f = scan(`T=ghp_${rand(36)}`)[0];
        expect([f.rule, f.severity]).toEqual(["github-token", "medium"]);
        expect(f.reason).toMatch(/checksum/);
    });
    it("treats documentation examples and signed links as low", () => {
        expect(top(`key: AKIA${"IOSFODNN7"}EXAMPLE`)).toEqual(["aws-access-key", "low"]);
        expect(top(`https://s3.test/x?AWSAccessKeyId=AKIA${rand(16, "Q7RT2ZXC4VBN6MKJ")}`)).toEqual(["aws-access-key", "low"]);
    });
    it("every rule is complete and links to https", () => {
        for (const r of RULES) {
            expect(r.id && r.name && r.hint.length && r.revoke.text).toBeTruthy();
            expect(r.revoke.url ?? "https://").toMatch(/^https:\/\//);
            expect(() => new RegExp(r.re, `g${r.flags ?? ""}`)).not.toThrow();
        }
        expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    });
});

describe("structured secrets", () => {
    const pem = (label, extra = "") => `-----BEGIN ${label}PRIVATE KEY-----\n${extra}${rand(200)}\n-----END ${label}PRIVATE KEY-----`;
    it("private keys", () => {
        expect(top(pem("RSA "))).toEqual(["private-key", "high"]);
        expect(top(pem("ENCRYPTED "))).toEqual(["private-key", "medium"]);
        expect(scan('if (s.startsWith("-----BEGIN PRIVATE KEY-----")) {', "a.js")).toEqual([]);
    });
    it("tokens by role and expiry", () => {
        expect(top(jwt({ role: "service_role" }))).toEqual(["jwt", "high"]);
        expect(top(jwt({ role: "anon" }))).toEqual(["jwt", "low"]);
        expect(top(jwt({ exp: 1600000000 }))).toEqual(["jwt", "low"]);
        expect(top(jwt({ exp: 1900000000 }))).toEqual(["jwt", "medium"]);
    });
    it("addresses, headers and SQL", () => {
        expect(top("postgres://app:Tr4ins9x@db.prod.test/x")).toEqual(["url-credentials", "high"]);
        expect(top("postgres://app:Tr4ins9x@localhost/x")).toEqual(["url-credentials", "low"]);
        expect(top("postgres://app:${DB_PASS}@db.prod.test/x")).toBeUndefined();
        expect(top(`curl -H "Authorization: Basic ${btoa("bob:Tr4ins9x")}"`, "x.sh")).toEqual(["auth-header", "medium"]);
        expect(top("CREATE USER bob WITH PASSWORD 'Tr4ins9x';", "x.sql")).toEqual(["sql-password", "medium"]);
    });
});

describe("plain name = value", () => {
    it.each([["DB_PASSWORD=Tr4ins9x!", "password", "medium"], ["POSTGRES_PASSWORD: postgres", "password", "low"], [`api_key: ${rand(32)}`, "generic-secret", "medium"]])("%s", (text, rule, severity) => {
        expect(top(text)).toEqual([rule, severity]);
    });
    it.each([
        "password: ${DB_PASSWORD}", "api_key = <your-api-key>", "SECRET=changeme-please", "token: null", "password_file: /run/secrets/db1",
        "public_key: abcdef1234567890abcd", "POSTGRES_HOST_AUTH_METHOD: scram-sha-256", "keyboard = qwerty12345678",
        "password: $2b$12$abcdefghijklmnopqrstuv", "tokenizer: bert-base-uncased-v2", "token_url: https://login.test/oauth2/token1",
    ])("ignores %s", (text) => expect(scan(text)).toEqual([]));
    it("needs quotes in source code", () => {
        expect(scan("password = getPassword1()", "a.py")).toEqual([]);
        expect(top('password = "Tr4ins9x!"', "a.py")).toEqual(["password", "medium"]);
    });
});

describe("output is safe to show", () => {
    const token = github();
    const text = `# config\nTOKEN=${token}\nDB=postgres://a:Tr4ins9x@db.prod.test/x\n`;
    it("no finding contains the secret, and line numbers are right", () => {
        const f = scan(text);
        expect(JSON.stringify(f)).not.toContain(token);
        expect(JSON.stringify(f)).not.toContain("Tr4ins9x");
        expect(f.map((x) => x.line)).toEqual([2, 3]);
        expect(mask("TEST-KEY-123")).toBe("TES•••••••• (12 characters)");
        expect(mask(token)).toBe("ghp_•••••••• (40 characters)");
        expect(mask("abc12345")).not.toMatch(/abc|345/);
        expect(scan("SMTP_PASSWORD=Tr4ins-and-T1ckets-77")[0].preview).toBe("•••••••• (21 characters)");
    });
    it("redacts everything it found and keeps the rest", () => {
        const out = redact(text, scan(text));
        expect(out).toBe("# config\nTOKEN=[REDACTED GitHub token]\nDB=postgres://a:[REDACTED Password inside an address]@db.prod.test/x\n");
        expect(scan(out)).toEqual([]);
    });
    it("scanning makes no network request", () => {
        const f = vi.fn();
        vi.stubGlobal("fetch", f);
        vi.stubGlobal("XMLHttpRequest", f);
        scan(text);
        expect(f).not.toHaveBeenCalled();
    });
});

it.each([
    ["dashes", "-".repeat(400_000)], ["one word", "a".repeat(400_000)], ["pem heads", "-----BEGIN RSA PRIVATE KEY-----\n".repeat(12_000)],
    ["pem heads, far end", `${"-----BEGIN RSA PRIVATE KEY-----\n".repeat(12_000)}-----END RSA PRIVATE KEY-----`],
    ["pem heads, unclosed end", `${"-----BEGIN RSA PRIVATE KEY-----\n".repeat(12_000)}-----END `],
    ["addresses", "a://".repeat(100_000)], ["names", "password".repeat(2_000).concat("\n").repeat(20)], ["jwt", "eyJ".repeat(130_000)],
    ["pairs", 'password="Tr4ins9x"\n'.repeat(20_000)], ["sql", "IDENTIFIED BY ".repeat(28_000)],
])("hostile input stays fast: %s", (_, text) => {
    const start = performance.now();
    expect(scan(text).length).toBeLessThanOrEqual(MAX_FINDINGS);
    expect(performance.now() - start).toBeLessThan(3000);
});

describe("sources", () => {
    it("skips binaries, dependencies and oversized files", () => {
        expect([isScannable("src/a.js", 10), isScannable(".env", 10), isScannable("a/node_modules/b.js", 10), isScannable("x.png", 10),
            isScannable("package-lock.json", 10), isScannable("a.js", 9e6), isScannable(".git/config", 10)]).toEqual([true, true, false, false, false, false, false]);
    });
    const reply = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => "0" }, json: async () => body, text: async () => body });
    it("reads a public repository from GitHub only, settings files first", async () => {
        const urls = [];
        const res = await loadRepoFiles("o/r", { maxFiles: 2, fetchFn: async (u) => {
            urls.push(u);
            if (u.includes("/git/trees/")) return reply({ truncated: false, tree: ["src/a.js", "src/b.js", "conf/.env", "x.png"].map((path) => ({ type: "blob", path, size: 5 })) });
            return reply("hello");
        } });
        expect(res.files.map((f) => f.name)).toEqual(["conf/.env", "src/a.js"]);
        expect(res.skipped).toBe(1);
        expect(urls.every((u) => /^https:\/\/(api\.github|raw\.githubusercontent)\.com\//.test(u))).toBe(true);
    });
    it("explains a missing repository and the rate limit", async () => {
        await expect(loadRepoFiles("o/r", { fetchFn: async () => reply({}, 404) })).rejects.toThrow(/private/i);
        await expect(loadRepoFiles("o/r", { fetchFn: async () => reply({}, 403) })).rejects.toThrow(/limit/);
    });
    it("groups by kind, most serious first, and the example shows each level of result", () => {
        const f = scan(exampleText());
        expect(f.map((x) => x.rule)).toEqual(["github-token", "url-credentials", "password"]);
        const g = groupFindings([...f].reverse().concat(f[2]));
        expect(g.map((x) => [x.severity, x.places.length])).toEqual([["high", 1], ["high", 1], ["medium", 2]]);
    });
    it("summarises", () => {
        expect(summarise([{ severity: "low" }]).tone).toBe("muted");
        expect(summarise([{ severity: "high" }, { severity: "low" }]).label).toMatch(/1/);
        expect(summarise([]).label).toMatch(/No known/);
    });
});
