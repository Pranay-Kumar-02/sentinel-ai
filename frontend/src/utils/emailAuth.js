// Email authentication status helpers (RFC 8601 result words from the backend).

const PASS = new Set(["pass", "valid"]);
const FAIL = new Set(["fail", "hardfail", "invalid"]);
const WEAK = new Set(["softfail", "neutral", "none", "policy"]);
const ERROR = new Set(["temperror", "permerror"]);

/** "pass" | "fail" | "weak" | "error" | "unchecked" */
export function authKind(status) {
    if (status === true) return "pass";
    if (status === false) return "fail";
    const s = String(status ?? "").toLowerCase();
    if (PASS.has(s)) return "pass";
    if (FAIL.has(s)) return "fail";
    if (WEAK.has(s)) return "weak";
    if (ERROR.has(s)) return "error";
    return "unchecked";
}

/** One-line summary for the SPF/DKIM/DMARC banner; never implies a failure that wasn't observed. */
export function summarizeAuth(statuses) {
    const kinds = statuses.map(authKind);
    const count = (k) => kinds.filter((x) => x === k).length;
    const pass = count("pass"), fail = count("fail"), checked = kinds.length - count("unchecked");
    if (fail > 0) return { tone: "red", text: `✕ ${fail} of ${kinds.length} checks failed`, pass, checked };
    if (checked === 0) return { tone: "muted", text: "No authentication evidence in this message (paste the full original source)", pass, checked };
    if (pass === kinds.length) return { tone: "green", text: "✓ All authentication checks passed", pass, checked };
    return { tone: "amber", text: `⚠ ${pass} of ${kinds.length} checks passed, ${kinds.length - checked} not checked`, pass, checked };
}
