// One plain report for every result page. The PDF and the STIX file are both made
// from it, so they can never say different things. Every value comes from the
// server's answer; nothing is guessed here.
//
// { kind, subject, verdict, title, summary, when, text, findings, steps, checks, facts, notes,
//   seen:       [{ type, value, name?, note?, known?, bad? }]   type is a STIX type; bad = { source, reason, url };
//                                                               known = what the reputation sources said about it
//   links:      [[from, to]]                            a name and the address it points to
//   flaws:      [{ id, text, url, tier, reasons, malware, packages: [{ name, version, ecosystem }] }]
//   techniques: [{ id, name }] }                        suggested by the AI model

import { analysisMode } from "./analysisMode";
import { defangText } from "./cmdCheck";
import { STATUS_META } from "./ctWatch";
import { tierStyle } from "./cvePriority";
import { packageLabel, safeHttpsUrl, upgradePlan } from "./depsReport";
import { dayText, domainHeadline, runsOn, sourceChecks } from "./domainReport";
import { reportView } from "./reportView";
import { allFindings, checkRows, checkedText, headline, linkChecks, nextSteps, whatToDo } from "./scanReport";
import { normalizeVerdict } from "./riskCalculator";

const IP4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;
const HOST = /^(?=.{4,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i;
const count = (n, one) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** Takes "hxxp" and "[.]" out again. Machines need the real value; people see the safe one. */
export const refang = (text) => String(text ?? "").replace(/^hxxp/i, "http").replace(/^fxp/i, "ftp").replaceAll("[.]", ".").replaceAll("[:]", ":");

/** { type, value } for an address of any kind, or null when it is not one. */
export function observable(raw) {
    const value = refang(raw).trim();
    if (/^(?:https?|ftp):\/\/[^\s/]/i.test(value)) return { type: "url", value };
    if (IP4.test(value)) return { type: "ipv4-addr", value };
    if (/^[0-9a-f:]*:[0-9a-f:]*:[0-9a-f:.]*$/i.test(value) && value.length > 2) return { type: "ipv6-addr", value: value.toLowerCase() };
    if (/^[^\s@<>"]+@[^\s@<>"]+$/.test(value) && HOST.test(value.split("@")[1])) return { type: "email-addr", value };
    return HOST.test(value) ? { type: "domain-name", value: value.toLowerCase() } : null;
}

/** Collects what was seen, each value once. A source's warning is kept when a value comes twice. */
function collector() {
    const all = new Map();
    return {
        add(raw, more = {}) {
            const item = raw && observable(raw);
            if (!item) return null;
            const key = `${item.type}|${item.value}`, old = all.get(key);
            all.set(key, { ...item, ...old, ...more, ...(old?.bad && { bad: old.bad }) });
            return item.value;
        },
        list: () => [...all.values()],
    };
}

/** Only an outside source that lists this very address makes it "bad". Our own rules never do. */
function listedBy(check) {
    const hits = (check.findings ?? []).filter((f) => f.category === "reputation" && f.severity === "high" && f.confidence === "high");
    return hits.length ? { source: hits.map((f) => f.source).join(" and "), reason: hits.map((f) => f.title).join(". "), url: hits[0].source_url ?? null } : undefined;
}

const REPUTATION = ["VirusTotal", "Google Safe Browsing"];
/** What the reputation sources said. "Not listed" is said only about a source that really answered. */
function reputation(check) {
    const weak = (check.findings ?? []).filter((f) => f.category === "reputation").map((f) => f.title);
    const asked = (check.sources ?? []).filter((s) => s.status === "ok" && REPUTATION.includes(s.source)).map((s) => s.source);
    return weak.length ? weak.join(". ") : asked.length ? `Not listed by ${asked.join(" or ")} at the time of the check` : undefined;
}

/** Adds one checked link or domain with its address. */
function addCheck(seen, links, check) {
    const bad = listedBy(check), known = reputation(check);
    if (check.url_analyzed) seen.add(check.url_analyzed, { ...(known && { known }), ...(bad && { bad }) });
    const name = seen.add(check.domain), ip = seen.add(runsOn(check).ip);
    if (name && ip && name !== ip) links.push([name, ip]);
}

const address = (header) => /<([^<>\s]+@[^<>\s]+)>/.exec(header ?? "")?.[1] ?? /[^\s<>"',;]+@[^\s<>"',;]+/.exec(header ?? "")?.[0];
const facts = (rows) => rows.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false).map(([k, v]) => [k, String(v)]);
const day = (v) => (Number.isNaN(Date.parse(v ?? "")) ? null : dayText(Date.parse(v)));
const base = { verdict: null, text: null, findings: [], steps: [], checks: [], facts: [], notes: [], seen: [], links: [], flaws: [], techniques: [] };

const PICTURE = /\.(?:png|jpe?g|webp|bmp|gif|tiff?)$/i;
const READ = "The text was read from a picture by a program, which can mistake letters. Compare every address with the picture before you use it.";

/** A message, a link, an email or a file. `sha256` is worked out in the browser from the file you chose. */
export function scanCase(result, { input = "", label = "Message", sha256 = null } = {}) {
    const view = reportView(result), email = result.email_forensics, file = result.forensics;
    const seen = collector(), links = [], head = headline(result);
    linkChecks(result).forEach((c) => addCheck(seen, links, c));
    view.urls.forEach((u) => seen.add(u));
    const h = email?.parsed_headers ?? {};
    if (email) {
        // Never the person it was sent to: that is the victim, not evidence.
        [[h.from, "Sender"], [h.reply_to, "Replies go to"]].forEach(([v, note]) => seen.add(address(v), { note }));
        seen.add(email.sender_domain, { note: "Sender's domain" });
        seen.add(email.originating_ip, { note: "Where the email started" });
    } else view.emails.forEach((e) => seen.add(e));
    const { notice } = analysisMode(result);
    const name = file?.filename;
    return {
        ...base,
        kind: email ? "Email" : file ? "File" : linkChecks(result)[0] === result ? "Link" : "Message",
        subject: name ?? (email ? h.subject || "Email" : label),
        verdict: normalizeVerdict(view.verdict), title: head.title, summary: head.why,
        when: result.retrieved_at ?? email?.retrieved_at ?? null,
        text: checkedText(result, input) || null,
        findings: allFindings(result).map((f) => (f.places?.length > 1 ? { ...f, places: f.places.slice(0, 5).map((p) => defangText(p.code)), more: Math.max(0, f.count - 5) } : { ...f, places: [] })),
        steps: whatToDo(result),
        checks: checkRows(result),
        facts: facts([
            ["From", h.from], ["Reply to", h.reply_to], ["Subject", h.subject], ["Date in the email", h.date],
            ["Sender proved (SPF, DKIM, DMARC)", email && [email.authentication?.spf, email.authentication?.dkim, email.authentication?.dmarc].map((x) => (typeof x === "string" ? x : x?.result ?? x?.status ?? "none")).join(", ").replaceAll("_", " ")],
            ["Attached files", email?.attachments?.join(", ")], ["File", name], ["SHA-256", name && sha256], ["Kind of attack", view.attackType],
            ["AI model's confidence", view.confidence !== null && `${view.confidence}%`],
            ["Phone numbers in it", view.phones.join(", ")],
        ]),
        notes: [notice, ...(file?.inspection?.limits ?? []), PICTURE.test(name ?? "") && file.extracted_text && READ, view.explainedByAi && view.explanation && `The AI model's own words, which can be wrong: ${view.explanation}`].filter(Boolean),
        seen: [...(name && sha256 ? [{ type: "file", value: sha256, name }] : []), ...seen.list()],
        links, techniques: view.techniques.map((t) => ({ id: t.id, name: t.name })),
    };
}

export function domainCase(result) {
    const head = domainHeadline(result), on = runsOn(result), w = result.whois ?? {}, seen = collector(), links = [];
    addCheck(seen, links, result);
    return {
        ...base, kind: "Domain", subject: result.domain ?? result.url_analyzed, verdict: head.verdict, title: head.title, summary: head.why, when: result.retrieved_at ?? null,
        findings: result.findings ?? [], steps: nextSteps(result), checks: sourceChecks(result), seen: seen.list(), links,
        facts: facts([["Address checked", result.url_analyzed], ["Registered", day(w.created)], ["Paid until", day(w.expires)], ["Registrar", typeof w.registrar === "string" && w.registrar], ["IP address", on.ip], ["Hosted by", on.host], ["Location of the address", on.place], ["Name servers", on.servers.join(", ")]]),
        notes: result.checks_unavailable?.length ? [`These could not run: ${result.checks_unavailable.join(", ")}. The answer could be different with them.`] : [],
    };
}

/** `ranIt`: what to do for someone who already ran the command. */
export function commandCase(data, command, title, ranIt = []) {
    const { urls = [], hosts = [], ips = [] } = data.indicators ?? {}, seen = collector();
    [...urls, ...hosts, ...ips].forEach((x) => seen.add(x, { note: "In the command" }));
    return {
        ...base, kind: "Command", subject: "A command to paste", verdict: data.verdict, title, summary: data.summary, text: command,
        findings: data.findings, steps: [data.findings.length && data.advice, ...ranIt.map((s) => `If you already ran it: ${s}`)].filter(Boolean), seen: seen.list(),
        notes: [...data.decoded_layers.map((l, i) => `Hidden layer ${i + 1} (${l.kind}): ${l.decoded}`), data.limitations],
    };
}

const place = (l) => `${l.file}${l.line ? `, line ${l.line}` : ""}`;
const withPlaces = (list) => list.map((f) => ({ ...f, places: (f.evidence?.locations ?? []).slice(0, 5).map(place), more: Math.max(0, (f.evidence?.count ?? f.evidence?.locations?.length ?? 0) - 5) }));
const github = (name) => (/^[\w.-]+\/[\w.-]+/.test(name ?? "") ? `https://github.com/${name.match(/^[\w.-]+\/[\w.-]+/)[0]}` : null);

export function repoCase(data, { title, verdict }) {
    const { source, packages } = data, url = source.commit ? github(source.name) : null;
    return {
        ...base, kind: "Repository", subject: source.name, verdict, title, when: null,
        summary: `${count(data.files_read, "settings or lock file")} read. ${count(data.runs.length + data.more_runs, "command")} would start without anyone typing it.`,
        findings: withPlaces(data.findings), steps: data.response.map((s) => `${s.title}. ${s.text}`),
        facts: facts([["Commit", source.commit], ["Package versions compared with known malware", packages?.checked]]),
        notes: [...data.errors.map((e) => `${e.file} was not checked. ${e.error}`), data.limitations],
        seen: url ? [{ type: "url", value: url, note: "The repository that was checked" }] : [],
    };
}

export function workflowCase(data, title) {
    const { high, medium, low } = data.counts, url = data.sent.length && !/\s|\.ya?ml$/i.test(data.label) ? github(data.label) : null;
    return {
        ...base, kind: "GitHub workflows", subject: data.label, title, summary: `${count(data.files.length, "file")} checked. Problems: ${high} serious, ${medium} medium, ${low} minor.`,
        findings: withPlaces(data.findings), notes: [...data.errors.map((e) => `${e.file} was not checked: ${e.error}`), data.limitations],
        seen: url ? [{ type: "url", value: url, note: "The repository that was checked" }] : [],
    };
}

export function dependencyCase(data, title, filename) {
    const flaws = new Map();
    for (const v of data.items) {
        const id = v.cve ?? v.id;
        if (!flaws.has(id)) flaws.set(id, { id, text: v.summary ?? "", url: safeHttpsUrl(v.url), tier: tierStyle(v.priority.tier).label, reasons: v.priority.reasons.map((r) => r.text), malware: Boolean(v.malware), packages: [] });
        flaws.get(id).packages.push({ name: v.package.name, version: v.package.version, ecosystem: v.package.ecosystem ?? null, fixed: v.fixed_versions ?? [] });
    }
    return {
        ...base, kind: "Dependencies", subject: filename || data.format, title, when: data.evaluated_at ?? null,
        summary: `${count(data.vulnerabilities, "known flaw")} in ${data.vulnerable_packages} of ${count(data.packages_checked, "package")}.`,
        steps: upgradePlan(data).map((p) => `${p.name} ${p.version}: ${p.advice.replaceAll(" · ", ". ")}`), flaws: [...flaws.values()],
        notes: [`Read as ${data.format}. Advisories from ${data.source}.`, ...data.notes, data.limitations],
    };
}

/** Names close to a domain. None of them is called harmful: that was not checked. */
export function lookalikeCase(data, title) {
    const seen = collector();
    data.registered.forEach((r) => seen.add(r.domain, { note: `Close to ${data.original_domain}${r.live === true ? ", opens a website" : r.live === false ? ", no website opened" : ""}` }));
    return {
        ...base, kind: "Look-alike names", subject: data.original_domain, title, summary: `${data.total_permutations} close names were tried in DNS.`, seen: seen.list(),
        notes: ["In use does not mean harmful. Some may be your own or belong to unrelated businesses. Who owns each name was not checked."],
    };
}

/** What the numbers rest on: without an answer from the certificate search, "0 found" would be false. */
const certificateSummary = (data) => (data.completeness === "names_only" ? `The certificate search did not answer. ${count(data.names_tried, "likely name")} looked up in DNS instead.`
    : `${count(data.certificates_found, "valid certificate")} found${data.completeness === "incomplete" ? " before the search stopped" : ""}.`);

export function certificateCase(data, title) {
    const seen = collector();
    const review = data.items.filter((i) => i.status === "investigate" || i.status === "inactive");
    review.forEach((i) => seen.add(i.site, { note: [STATUS_META[i.status]?.label, ...i.signals].filter(Boolean).join(". ") }));
    return {
        ...base, kind: "Certificates", subject: data.official_domain ?? data.brand, title, summary: certificateSummary(data), seen: seen.list(),
        notes: ["No sign that these sites are yours is not proof that they are harmful.", data.completeness_note, ...data.limitations].filter(Boolean),
    };
}

/** The report as plain text, for a ticket or a chat. */
export function caseText(c, clean = (x) => x) {
    return [
        `Sentinel report: ${c.kind}, ${c.subject}`, c.title, c.summary,
        c.findings.length && `\nFindings:\n${c.findings.map((f, i) => `${i + 1}. ${f.title} (${f.severity}, ${f.confidence} confidence). ${f.explanation}`).join("\n")}`,
        c.flaws.length && `\nFlaws:\n${c.flaws.map((f) => `- ${f.id} (${f.tier}): ${f.packages.map(packageLabel).join(", ")}`).join("\n")}`,
        c.steps.length && `\nWhat to do:\n${c.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
        c.seen.length && `\nAddresses in it:\n${c.seen.map((s) => `- ${s.name ? `${s.name}, SHA-256 ` : ""}${s.value}${s.bad ? ` (listed as harmful by ${s.bad.source})` : ""}`).join("\n")}`,
        c.notes.length && `\nLimits:\n${c.notes.map((n) => `- ${n}`).join("\n")}`,
    ].filter(Boolean).map(clean).join("\n");
}

/** An address that no mail program turns into a link. */
const plain = (s) => (s.type === "url" || s.type === "file" ? defangText(s.value) : String(s.value).replaceAll(".", "[.]"));
/** The parts of a finished check that belong in a report. The checked text itself is left out: it can hold personal data. */
export function evidenceOf(report) {
    const bad = report.seen.filter((s) => s.bad), rest = report.seen.filter((s) => !s.bad);
    return {
        kind: report.kind, subject: String(report.subject).slice(0, 160), title: report.title,
        findings: report.findings.slice(0, 8).map((f) => f.title),
        seen: [...bad, ...rest].slice(0, 12).map((s) => `${plain(s)}${s.bad ? ` (listed by ${s.bad.source})` : ""}`),
        flaws: report.flaws.slice(0, 12).map((f) => f.id),
    };
}
