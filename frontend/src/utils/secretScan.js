// Secret Scanner engine. Runs entirely in the browser: this module makes no
// network requests, and callers must never send a finding's text anywhere.
// Evaluation: frontend/eval/secretScan.eval.mjs -> docs/eval/secretscan-*.md

import { GENERIC_REVOKE, KEY_REVOKE, RULES } from "./secretRules.js";

export const MAX_TEXT = 2 * 1024 * 1024;
const MAX_LINE = 20000; // longer lines are minified or data; only known formats are searched there
export const MAX_FINDINGS = 2000;
const LEVELS = ["high", "medium", "low"];

const compiled = RULES.map((r) => ({ ...r, regex: new RegExp(r.re, `g${r.flags ?? ""}`) }));

// ── Value checks ─────────────────────────────────────────────────────────────
export function entropy(s) {
    const counts = new Map();
    for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
    let h = 0;
    for (const n of counts.values()) h -= (n / s.length) * Math.log2(n / s.length);
    return h;
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export function crc32Base62(text) {
    let crc = 0xffffffff;
    for (let i = 0; i < text.length; i++) {
        crc ^= text.charCodeAt(i);
        for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    let n = (crc ^ 0xffffffff) >>> 0;
    let out = "";
    while (n > 0) { out = BASE62[n % 62] + out; n = Math.floor(n / 62); }
    return out.padStart(6, "0");
}

/** GitHub and npm tokens end in a checksum of the random part. */
function checksumOk(token) {
    const body = token.slice(4);
    return crc32Base62(body.slice(0, -6)) === body.slice(-6);
}

const PLACEHOLDER = /example|placeholder|change[-_ ]?(?:me|it|this)|replace[-_ ]?(?:me|with|this)|your[-_ .]?\w|xxxx|\*\*\*|\.\.\.|<[^>]*>|\$\{|\$\(|\{\{|%\(|%s|#\{|insert[-_ ]|dummy|redacted|todo|sample|not[-_ ]?a[-_ ]?real|foobar|lorem|1234567890?$|^(?:0123456789|abcdef)/i;
const NOT_A_VALUE = /^(?:true|false|null|none|nil|undefined|string|str|int|bytes|required|optional|yes|no|enabled|disabled|default|password|passwd|secret|token|key|empty|unset|void|self|this|new|return|function|object|n\/a)$/i;

function isPlaceholder(v) {
    return PLACEHOLDER.test(v) || /^(.)\1*$/.test(v) || new Set(v).size < Math.min(4, v.length);
}

// ── Generic "name = value" credentials ───────────────────────────────────────
const NAME = "(?:pass(?:word|wd|phrase|code)?|pwd|secret|token|api[_-]?key|apikey|auth(?:key)?|credentials?|private[_-]?key|access[_-]?key|secret[_-]?key|encryption[_-]?key|signing[_-]?key|client[_-]?secret)";
// A bounded prefix and suffix keep matching linear on hostile text.
const ASSIGN = new RegExp(
    `(?<![\\w.-])["'\`]?([\\w.-]{0,40}?${NAME}[\\w-]{0,20})\\\\{0,3}["'\`]?\\]?\\s{0,20}(?::=|=>|===?|[:=]|,|\\()\\s{0,20}(?:[a-zA-Z]{1,8}\\()?((?:\\\\{0,3}["'\`])?)([^\\s"'\`,;\\\\]{4,300})`, "gi");
// Names that mention a key or token but hold something harmless.
const HARMLESS_NAME = /(?:^|[_.-])(?:public|pub|foreign|primary|sort|partition|cache|unique|index|row|object|bucket|csrf|xsrf)[_-]?(?:key|token)|(?:key|token|secret|password|passwd|credentials?)s?[_-]?(?:id|ids|name|file|path|url|uri|type|length|len|size|field|label|hint|prefix|suffix|endpoint|expiry|expires|expiration|ttl|count|format|policy|policies|reset|regex|pattern|algorithm|alg|manager|provider|store|service|class|input|placeholder|error|required|min|max|validator|version|address|ref|arn|method|scheme|encryption|mode|change|changed|submit|confirm|confirmation|strength|expired|title|message|hash|digest|fingerprint|checksum)(?![a-z])|author|passed|passes|passive|passenger|bypass|compass|token(?:ize|izer)|jsonwebtoken|phpass|(?:^|_)hash(?:ed)?(?:_|$)/i;
// Values that describe how a credential is handled: hashes, algorithm names, variable names.
const DESCRIPTION = /^\$\w{1,12}\$|^\w{0,20}(?:sha|pbkdf2|bcrypt|argon2)[\w-]{0,20}(?:$|\$)|^(?:scram-)?(?:sha|md)-?\d|^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$|^\$t\(|^\$[A-Za-z_]/;
// Defaults that attackers try first.
const DEFAULT_PASSWORD = /^(?:password\d{0,4}|passwd|admin\d{0,4}|administrator|root|toor|postgres|mysql|guest|secret|qwerty\d{0,3}|letmein|welcome\d{0,2}|12345\d{0,5}|changeme|changeit)$/;
const WEAK_NAME = /pass|pwd/i;
// In these files a value without quotes is data, not code.
const CONFIG_FILE = /(?:^|[/\\.])(?:env(?:\.\w+)?|ya?ml|properties|ini|cfg|conf|config|toml|txt|md|rst|adoc|log|sh|bash|bat|cmd|dockerfile|npmrc|pypirc|netrc|pgpass|tfvars|credentials|csv|http|service|cnf|travis|example|sample|dist|template|tpl)$/i;
const SETTINGS_FILE = /(?:^|[/\\.])(?:env(?:\.\w+)?|ya?ml|properties|ini|cnf|conf|cfg|toml|tfvars|npmrc|pgpass|example|sample|dist)$/i;

function genericVerdict(name, value, quoted, configFile, settingsFile) {
    if (WEAK_NAME.test(name) && !HARMLESS_NAME.test(name) && DEFAULT_PASSWORD.test(value) && (quoted || settingsFile)) return ["low", "medium"];
    if (DESCRIPTION.test(value)) return null;
    if (HARMLESS_NAME.test(name) || isPlaceholder(value) || NOT_A_VALUE.test(value)) return null;
    if (/^(?:https?:|\/|\.\/|~\/|[a-z]:\\)/i.test(value) || /[(){}[\]<>$]/.test(value.slice(0, -1)) && !quoted) return null;
    if (!quoted) {
        if (!configFile) return null;
        if (/^[\w$]+(?:\.[\w$]+)+[();]*$/.test(value) && entropy(value) < 4) return null; // object.property
    }
    const h = entropy(value);
    const digit = /\d/.test(value);
    const letter = /[a-z]/i.test(value);
    if (WEAK_NAME.test(name)) {
        // People choose passwords, so shape says little; plain words are usually labels or prose.
        if (value.length < 6 || value.length > 100) return null;
        if (/^[a-z]+(?:[ _.-][a-z]+)*$/i.test(value) && !quoted && !settingsFile) return null;
        if (/^\p{Lu}\p{Ll}+:?$/u.test(value) || /:$/.test(value) || /^[).+]/.test(value) || /^[^\x20-\x7e]/.test(value)) return null; // a label such as "Password: Required"
        return digit && letter ? ["medium", "medium"] : ["low", "low"];
    }
    if (value.length < 12 || !digit || !letter || /@[\w.-]+[:/]/.test(value)) return null;
    if (/^v?\d+(?:\.\d+)+/.test(value) || /^\d{4}-\d\d-\d\d/.test(value)) return null;
    if (h < 3) return null;
    return h >= 3.5 && value.length >= 20 ? ["medium", "medium"] : ["medium", "low"];
}

// ── Structured formats ───────────────────────────────────────────────────────
function decodePart(part) {
    try {
        return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    } catch {
        return null;
    }
}

function describeJwt(token, now) {
    const [h, p] = token.split(".");
    const header = decodePart(h);
    if (!header || typeof header !== "object" || !("alg" in header || "typ" in header || "enc" in header)) return null;
    const claims = decodePart(p);
    if (claims?.role === "service_role") return ["high", "high", "Supabase service_role key: it bypasses every row-level security rule."];
    if (claims?.role === "anon") return ["low", "high", "Supabase anon key: public by design, as long as row-level security is on."];
    if (claims?.sub === "1234567890") return ["low", "high", "The sample token from jwt.io."];
    if (typeof claims?.exp === "number" && claims.exp * 1000 < now) {
        return ["low", "high", `Expired on ${new Date(claims.exp * 1000).toISOString().slice(0, 10)}. The key that signed it still matters.`];
    }
    return ["medium", "high", claims?.exp ? "A signed token that has not expired yet." : "A signed token with no expiry date."];
}

const PEM_BEGIN = /-----BEGIN ((?:[A-Z0-9]+ ){0,4})PRIVATE KEY(?: BLOCK)?-----/g;
const JWT = /(?<![\w-])(ey[JK][\w-]{10,2000}\.ey[JK][\w-]{10,8000}\.[\w-]{10,2000})/g;
const URL_CREDS = /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s:/?#[\]@"'<>`]{0,100}):([^\s/?#@"'<>`]{3,200})@([\w.-]{1,200})/gi;
const AUTH_HEADER = /\b(?:authorization|auth)["'`]?\]?\s{0,5}[:=,]\s{0,5}["'`]?\s{0,3}(basic|bearer|token)\s{1,5}([\w=~+/.-]{8,2000})/gi;
// "Basic dXNlcjpwYXNz" or "Bearer 4f9c..." on its own, as in tests, HAR files and API collections.
const BARE_AUTH = /\b(Basic|Bearer)\s{1,3}([\w=~+/.-]{12,2000})/g;
const SQL_PASSWORD = /\b(?:(?:LOGIN|WITH|ROLE|USER|ENCRYPTED|SUPERUSER)[\s;-]{1,6}PASSWORD|IDENTIFIED\s{1,3}(?:WITH\s{1,3}\S{1,40}\s{1,3})?BY(?:\s{1,3}PASSWORD)?)\s{1,3}\\{0,2}(["'])([^"'\n]{4,100})/gi;
const PUTTY = /PuTTY-User-Key-File-\d: /g;

// ── Scan ─────────────────────────────────────────────────────────────────────
function lineIndex(text) {
    const starts = [0];
    for (let i = text.indexOf("\n"); i !== -1; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    return starts;
}

function lineOf(starts, pos) {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
}

/** Enough to recognise a key, never enough to use it. Passwords people choose show nothing. */
export function mask(secret, chosenByPerson = false) {
    const prefix = secret.match(/^(?:[a-z]+[-_])+/i)?.[0].length || 4;
    const shown = chosenByPerson ? 0 : Math.min(prefix, 12, Math.floor(secret.length / 4)); // at most a quarter
    return `${secret.slice(0, shown)}${"•".repeat(8)} (${secret.length} characters)`;
}

/**
 * Find credentials in one text. Findings carry `start`/`end` offsets for
 * redaction and a masked preview; they never contain the secret itself.
 */
export function scanText(text, file = "", now = Date.now()) {
    const findings = [];
    const taken = [];
    const starts = lineIndex(text);
    const free = (s, e) => !taken.some(([a, b]) => s < b && e > a);

    function add(rule, start, end, severity, confidence, reason) {
        if (findings.length >= MAX_FINDINGS || !free(start, end)) return;
        taken.push([start, end]);
        findings.push({
            rule: rule.id, name: rule.name, file, line: lineOf(starts, start), start, end, severity, confidence, reason,
            preview: mask(text.slice(start, end), /password|credentials|auth/.test(rule.id)), note: rule.note, revoke: rule.revoke,
        });
    }

    // Many headers can share one end line, so it is looked up once, not once per header.
    let endMark = 0;
    let endClose = 0;
    for (const m of text.matchAll(PEM_BEGIN)) {
        if (findings.length >= MAX_FINDINGS) break;
        if (endMark < m.index + 20) {
            endMark = text.indexOf("-----END ", m.index + 20);
            if (endMark === -1) break; // no header after this one has an end either
            endClose = text.indexOf("-----", endMark + 9) + 5;
        }
        const bodyStart = m.index + m[0].length;
        const end = endMark - m.index > 20000 ? bodyStart : endClose;
        const bodyText = text.slice(bodyStart, Math.min(endMark, bodyStart + 4000)); // enough to tell a key from a mention
        if (bodyText.replace(/[^A-Za-z0-9+/=]/g, "").length < 40) continue; // a header mentioned in code or docs
        const locked = m[1].includes("ENCRYPTED") || /Proc-Type: 4,ENCRYPTED/.test(bodyText);
        add({ id: "private-key", name: "Private key", revoke: KEY_REVOKE }, m.index, Math.max(end, m.index + m[0].length),
            locked ? "medium" : "high", "high", locked ? "Protected by a passphrase, which can be guessed offline." : "A complete private key block.");
    }
    for (const m of text.matchAll(PUTTY)) {
        add({ id: "private-key", name: "PuTTY private key", revoke: KEY_REVOKE }, m.index, m.index + m[0].length, "high", "high", "A PuTTY key file.");
    }

    for (const r of compiled) {
        if (!r.hint.some((h) => text.includes(h))) continue;
        for (const m of text.matchAll(r.regex)) {
            const secret = m[1];
            const start = m.index + m[0].indexOf(secret);
            if (r.entropy && entropy(secret) < r.entropy) continue;
            if (r.mustHave && !r.mustHave.test(secret)) continue;
            if (r.near && !r.near.test(text.slice(Math.max(0, start - 200), start + 200))) continue;
            if (r.id === "aws-access-key" && /(?:X-Amz-Credential|AWSAccessKeyId)=$/i.test(text.slice(Math.max(0, start - 20), start))) {
                add(r, start, start + secret.length, "low", "high", "Part of a signed link, which shows the key ID by design.");
            } else if (/example/i.test(secret) || isPlaceholder(secret.slice(4))) {
                add(r, start, start + secret.length, "low", "low", "Has the right format but looks like a documentation example.");
            } else if (r.check === "crc32" && !checksumOk(secret)) {
                add(r, start, start + secret.length, r.severity === "high" ? "medium" : r.severity, "medium", "The built-in checksum does not match, so it may be fake, altered or a newer format.");
            } else {
                add(r, start, start + secret.length, r.severity, "high", r.check ? "Matches the provider's format and its built-in checksum." : "Matches the provider's format.");
            }
        }
    }

    for (const m of text.matchAll(JWT)) {
        const d = describeJwt(m[1], now);
        if (d) add({ id: "jwt", name: "Signed token (JWT)", revoke: { text: "End the session or rotate the key that signs these tokens." } }, m.index, m.index + m[1].length, ...d);
    }
    for (const m of text.matchAll(URL_CREDS)) {
        const pass = m[3];
        if (isPlaceholder(pass) || NOT_A_VALUE.test(pass) || /[${}*]/.test(pass) || DESCRIPTION.test(pass) || /^%2f/i.test(pass) || /%2f/i.test(m[2]) || /example/i.test(m[4]) && !/\d/.test(pass)) continue;
        const start = m.index + m[1].length + m[2].length + 1;
        const local = /^(?:localhost|127\.|0\.0\.0\.0|db$|postgres$|mysql$|redis$)/i.test(m[4]);
        add({ id: "url-credentials", name: "Password inside an address", revoke: GENERIC_REVOKE }, start, start + pass.length,
            local ? "low" : /^[a-z]{1,8}$/i.test(pass) ? "medium" : "high", local ? "medium" : "high", local ? "Points at a local service." : "The address contains a user name and password.");
    }
    for (const m of text.matchAll(SQL_PASSWORD)) {
        if (/[<>{}$%*]/.test(m[2]) || PLACEHOLDER.test(m[2])) continue;
        const start = m.index + m[0].length - m[2].length;
        add({ id: "sql-password", name: "Password in a database command", revoke: GENERIC_REVOKE }, start, start + m[2].length,
            /\d/.test(m[2]) ? "medium" : "low", "medium", "A database account is created or changed with this password.");
    }
    for (const m of [...text.matchAll(AUTH_HEADER), ...text.matchAll(BARE_AUTH)]) {
        const value = m[2];
        if (m[1] === "Bearer" && (value.length < 20 || !/\d/.test(value))) continue;
        if (isPlaceholder(value) || !/[\d=]/.test(value) && entropy(value) < 3.5) continue;
        if (m[1].toLowerCase() === "basic") {
            let decoded;
            try { decoded = atob(value); } catch { continue; }
            if (!/^[\x20-\x7e]{1,100}:[\x20-\x7e]+$/.test(decoded)) continue;
        }
        const start = m.index + m[0].length - value.length;
        add({ id: "auth-header", name: "Authorization header", revoke: GENERIC_REVOKE }, start, start + value.length, "medium", "medium", "A login or token sent with a request.");
    }

    const configFile = !file || CONFIG_FILE.test(file);
    const settingsFile = !file || SETTINGS_FILE.test(file);
    for (let i = 0; i < starts.length; i++) {
        const from = starts[i];
        const line = text.slice(from, i + 1 < starts.length ? starts[i + 1] - 1 : text.length);
        if (line.length > MAX_LINE || line.length < 8) continue;
        for (const m of line.matchAll(ASSIGN)) {
            const value = m[2] ? m[3] : m[3].replace(/[)\]}>.\\]+$/, "");
            const v = genericVerdict(m[1], value, Boolean(m[2]), configFile, settingsFile);
            if (!v) continue;
            const start = from + m.index + m[0].length - m[3].length;
            const weak = WEAK_NAME.test(m[1]);
            add({ id: weak ? "password" : "generic-secret", name: weak ? "Password in plain text" : "Secret in plain text", revoke: GENERIC_REVOKE },
                start, start + value.length, v[0], v[1], `A value assigned to “${m[1].slice(-40)}”.`);
        }
    }

    return findings.sort((a, b) => LEVELS.indexOf(a.severity) - LEVELS.indexOf(b.severity) || a.start - b.start);
}

/** The text with every finding replaced, safe to paste into a ticket or an AI chat. */
export function redact(text, findings) {
    let out = "";
    let pos = 0;
    for (const f of [...findings].sort((a, b) => a.start - b.start)) {
        out += `${text.slice(pos, f.start)}[REDACTED ${f.name}]`;
        pos = f.end;
    }
    return out + text.slice(pos);
}
