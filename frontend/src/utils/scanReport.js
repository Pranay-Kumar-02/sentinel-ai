// Turns a scan answer into what the result page says. Every sentence here is
// built from fields the server returned.

import { analysisMode, ruleFindings, verdictConfidence } from "./analysisMode";
import { engineState } from "./engineStatus";
import { reportView } from "./reportView";
import { normalizeVerdict } from "./riskCalculator";

const RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

/** The checked links: a list for messages and files, the answer itself for a link scan. */
export function linkChecks(result) {
    if (Array.isArray(result?.osint_results)) return result.osint_results;
    return result?.overall_verdict ? [result] : [];
}

/** What a finding about a file or an attachment names, as the places shown under it. */
const withItems = (f) => (f.evidence?.items?.length ? { ...f, places: f.evidence.items.map((code) => ({ key: code, at: "", code })), count: f.evidence.count } : f);

/** Every finding in the answer, whichever check it came from, once each. */
export function allFindings(result) {
    const seen = new Set();
    return [
        ...(ruleFindings(result) ?? []),
        ...(result?.forensics?.findings ?? []).map(withItems),
        ...(result?.email_forensics?.findings ?? []).map(withItems),
        ...linkChecks(result).flatMap((c) => c.findings ?? []),
    ].filter((f) => {
        const key = f.id ?? `${f.title}|${f.entity}`;
        return seen.has(key) ? false : seen.add(key);
    });
}

/** The findings' advice, most urgent first. Remarks on how to read a finding are not steps. */
export function nextSteps(result) {
    const advice = allFindings(result).sort((a, b) => (RANK[a.severity] ?? 9) - (RANK[b.severity] ?? 9)).map((f) => f.recommendation);
    return [...new Set(advice.filter((r) => r && !/^(weigh together|on its own)/i.test(r)))];
}

const OPEN_FILE = "Open the file only if you expected it from this sender. Sentinel did not scan it for viruses.";

/** What to do. The AI model reads the words only, so what the file itself can do comes before its advice. */
export function whatToDo(result) {
    const calm = ["pdf", "docx"].includes(result?.forensics?.file_type) && result.forensics.ready_for_analysis !== false && ["SAFE", "UNKNOWN"].includes(normalizeVerdict(reportView(result).verdict));
    return [...new Set([...(calm ? [OPEN_FILE] : []), ...advice(result)])];
}

function advice(result) {
    const { recommendations } = reportView(result);
    if (!recommendations.length) return nextSteps(result);
    const parts = [...(result?.forensics?.findings ?? []), ...(result?.email_forensics?.findings ?? [])].filter((f) => f.evidence?.items && ["critical", "high"].includes(f.severity));
    return [...new Set([...parts.map((f) => f.recommendation), ...recommendations])];
}

/** What was checked: the text the server read out of a file, or what was typed. */
export function checkedText(result, input) {
    const f = result?.forensics;
    return f ? (f.extracted_text ?? f.qr_data ?? "") : input;
}

const SURE = { high: 0, medium: 1, low: 2 };

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** { verdict, title, why } for the head of the page. */
export function headline(result) {
    const verdict = normalizeVerdict(reportView(result).verdict);
    const findings = allFindings(result).sort((a, b) => (RANK[a.severity] ?? 9) - (RANK[b.severity] ?? 9) || (SURE[a.confidence] ?? 9) - (SURE[b.confidence] ?? 9));
    const top = findings[0];
    const signs = plural(findings.length, "warning sign");
    const sources = linkChecks(result).flatMap((c) => c.sources ?? []);
    const ran = sources.filter((s) => s.status === "ok").length;
    const checks = sources.length ? `${ran} of ${plural(sources.length, "link check")} ran.` : "";
    const { notice } = analysisMode(result);

    const unread = result?.forensics?.ready_for_analysis === false;
    if (verdict === "UNKNOWN" && top?.category === "payment") return { verdict, title: `${top.title}.`, why: [top.recommendation, notice].filter(Boolean).join(" ") };
    if (verdict === "UNKNOWN") {
        const error = result?.forensics?.error?.replace(/\.?$/, ".");
        return {
            verdict,
            title: error ? "The file could not be read" : unread ? "Nothing readable in this file" : "No clear answer",
            why: [error ?? (unread ? "No text or code was found in it, so there was nothing to check. That does not show it is safe." : findings.length ? `${signs} found.` : "No known warning signs were found, but that does not show it is safe."), notice].filter(Boolean).join(" "),
        };
    }
    if (verdict === "SAFE") {
        const c = verdictConfidence(result);
        return {
            verdict,
            title: "Nothing dangerous found",
            why: [findings.length ? `${signs} worth reading.` : null, checks, c !== null ? `Confidence is ${c}%.` : null, ["pdf", "docx"].includes(result?.forensics?.file_type) ? "This is not a virus scan." : null, ran < sources.length ? "The missing checks could still change this." : null].filter(Boolean).join(" "),
        };
    }
    const word = verdict[0] + verdict.slice(1).toLowerCase();
    return {
        verdict,
        title: top ? `${word}. ${top.title}.` : `${word}.`,
        why: top ? `${signs} found. ${top.recommendation ?? ""}`.trim() : reportView(result).explanation,
    };
}

const ENGINES = [
    ["findings", "Sentinel’s own rules"],
    ["impersonation", "Brand names in the text"],
    ["urgency", "Pressure and urgency"],
    ["ioc", "Links and addresses in the text"],
    ["llm", "AI model"],
    ["mitre", "MITRE ATT&CK mapping"],
    ["whois", "Domain registration"],
    ["geo", "Where the server is"],
    ["typo", "Look-alike of a known brand"],
    ["virustotal", "VirusTotal"],
    ["safebrowsing", "Google Safe Browsing"],
];
const TEXT_ONLY = new Set(["findings", "impersonation", "urgency", "ioc", "llm", "mitre"]);
const WORDS = { complete: "Done", pending: "Not reported", skipped: "Not run", error: "No answer" };

/** Rows for CheckRuns, from what the answer says about each check. */
export function checkRows(result) {
    const links = linkChecks(result);
    const linkOnly = links[0] === result;
    const asked = { ...result, osint_results: links };
    const inside = result?.forensics?.inspection?.ran, parts = result?.forensics?.findings ?? [];
    const rows = typeof inside === "boolean" ? [{ name: "Inside of the file", ran: inside, words: !inside ? "Could not be opened" : parts.length ? plural(parts.length, "finding") : "Nothing found" }] : [];
    return rows.concat(ENGINES.filter(([id]) => !linkOnly || !TEXT_ONLY.has(id)).map(([id, name]) => {
        if (id === "findings") {
            const f = ruleFindings(result);
            return { name, ran: f !== null, words: f === null ? "Not reported" : f.length ? plural(f.length, "finding") : "Nothing found" };
        }
        const { status, value } = engineState(asked, id);
        return { name, ran: status === "complete", words: value ?? WORDS[status] };
    }));
}
