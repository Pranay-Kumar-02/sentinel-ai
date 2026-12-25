// Writes a report (caseReport.js) as a STIX 2.1 bundle, the format that OpenCTI, MISP and
// other threat intelligence tools read. Specification: https://docs.oasis-open.org/cti/stix/v2.1/
//
// The file must not claim more than was found:
// - Addresses are only "seen". One becomes an indicator (a sign of an attack, which other
//   tools may block) only when an outside source lists that very address.
// - The checked text itself is left out, because these files are made to be shared.
// - Techniques that the AI model suggested carry the lowest confidence and say so.

const SPACE = "00abedb4-aa42-466c-9c01-fed23315a9b7"; // the specification's namespace for the IDs of addresses and files
const SENTINEL = "identity--5b0f8b0e-6c5b-4d0a-9a53-0f0f6d1c7f3e"; // Sentinel's own ID, the same in every file
const AMBER = "marking-definition--f88d31f6-486f-44da-b317-01333bde0b82"; // TLP:AMBER, defined by the specification
const LEVEL = { low: 15, medium: 50, high: 85 }; // the specification's None/Low/Med/High scale

/** UUID version 5: the same name always gives the same ID, so an address imported twice stays one address. */
export async function uuid5(name, space = SPACE) {
    const head = Uint8Array.from(space.replaceAll("-", "").match(/../g), (x) => parseInt(x, 16));
    const body = new TextEncoder().encode(name);
    const all = new Uint8Array(head.length + body.length);
    all.set(head);
    all.set(body, head.length);
    const h = new Uint8Array(await crypto.subtle.digest("SHA-1", all)).slice(0, 16);
    h[6] = (h[6] & 0x0f) | 0x50;
    h[8] = (h[8] & 0x3f) | 0x80;
    return [...h].map((b) => b.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** SHA-256 of a file, worked out in the browser. */
export async function sha256(file) {
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const quote = (v) => v.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
const pattern = (s) => (s.type === "file" ? `[file:hashes.'SHA-256' = '${s.value}']` : `[${s.type}:value = '${quote(s.value)}']`);

/** An address, file or program. The ID comes from its own value, keys in alphabetical order, as the specification asks. */
async function cyber(type, props) {
    return { type, spec_version: "2.1", id: `${type}--${await uuid5(JSON.stringify(props))}`, ...props };
}
const seenObject = (s) => (s.type === "file" ? cyber("file", { hashes: { "SHA-256": s.value }, name: s.name }) : cyber(s.type, { value: s.value }));

/** What the report says, for the description. Tools show this as text. */
function words(c) {
    const list = (title, rows) => (rows.length ? `${title}\n${rows.join("\n")}` : null);
    return [
        c.title, c.summary,
        list("Findings", c.findings.map((f, i) => `${i + 1}. ${f.title} (severity ${f.severity}, confidence ${f.confidence}). ${f.explanation}${f.source ? ` Source: ${f.source}.` : ""}`)),
        list("What to do", c.steps.map((s) => `- ${s}`)),
        list("Checks", c.checks.map((x) => `- ${x.name}: ${x.ran ? x.words : `not run (${x.words})`}`)),
        list("Limits", c.notes.map((n) => `- ${n}`)),
    ].filter(Boolean).join("\n\n");
}

/** The whole bundle. `now` and `uuid` can be fixed by tests. */
export async function toStix(c, { now = new Date(), uuid = () => crypto.randomUUID() } = {}) {
    const time = now.toISOString(), checked = Number.isNaN(Date.parse(c.when ?? "")) ? time : new Date(c.when).toISOString();
    const mark = { object_marking_refs: [AMBER] };
    const own = (type, props) => ({ type, spec_version: "2.1", id: `${type}--${uuid()}`, created_by_ref: SENTINEL, created: time, modified: time, ...props, ...mark });
    const link = (from, kind, to, more) => own("relationship", { relationship_type: kind, source_ref: from.id, target_ref: to.id, ...more });
    const out = [], byValue = new Map();

    for (const s of c.seen) {
        const object = { ...await seenObject(s), ...mark };
        out.push(object);
        byValue.set(s.value, object);
        if (s.bad) {
            const sign = own("indicator", {
                name: s.value.slice(0, 250), description: `${s.bad.reason}. Listed by ${s.bad.source}, looked up by Sentinel.`, indicator_types: ["malicious-activity"],
                pattern: pattern(s), pattern_type: "stix", valid_from: checked, confidence: LEVEL.high,
                ...(s.bad.url && { external_references: [{ source_name: s.bad.source, url: s.bad.url }] }),
            });
            out.push(sign, link(sign, "based-on", object));
        }
        const known = [s.note, s.known].filter(Boolean).join(". ");
        if (known) out.push(own("note", { abstract: "How it was seen", content: `${known}.`, object_refs: [object.id] }));
    }
    for (const [from, to] of c.links) if (byValue.has(from) && byValue.has(to)) out.push(link(byValue.get(from), "resolves-to", byValue.get(to), { description: "At the time of the check" }));
    // A finding about one address is attached to it. All findings are in the report's text as well.
    for (const f of c.findings) {
        const about = byValue.get(f.entity) ?? byValue.get(String(f.entity ?? "").toLowerCase());
        if (about) out.push(own("note", { abstract: f.title, content: [f.explanation, f.confidence_reason && `Why this confidence: ${f.confidence_reason}.`, f.false_positive_notes && `Could be harmless: ${f.false_positive_notes}`, f.limitations && `Limits: ${f.limitations}`].filter(Boolean).join("\n"), confidence: LEVEL[f.confidence], object_refs: [about.id] }));
    }
    const programs = new Map();
    for (const f of c.flaws) {
        const text = [f.text, `Sentinel's priority: ${f.tier}. ${f.reasons.join(". ")}.`].filter(Boolean).join("\n");
        const references = [/^CVE-/.test(f.id) ? { source_name: "cve", external_id: f.id } : { source_name: "osv", external_id: f.id }, ...(f.url ? [{ source_name: "advisory", url: f.url }] : [])];
        const flaw = f.malware
            ? own("malware", { name: `Malicious package ${f.packages[0].name}`, description: text, is_family: false, external_references: references })
            : own("vulnerability", { name: f.id, description: text, external_references: references });
        out.push(flaw);
        for (const p of f.packages) {
            const key = `${p.ecosystem}|${p.name}|${p.version}`;
            if (!programs.has(key)) {
                programs.set(key, { ...await cyber("software", { name: p.name, ...(p.ecosystem && { vendor: p.ecosystem }), version: p.version }), ...mark });
                out.push(programs.get(key));
            }
            out.push(link(programs.get(key), f.malware ? "related-to" : "has", flaw));
        }
    }
    for (const t of c.techniques) out.push(own("attack-pattern", {
        name: t.name, description: "Suggested by an AI model from the text. The ID exists in MITRE ATT&CK, but nobody confirmed that it fits.", confidence: LEVEL.low,
        external_references: [{ source_name: "mitre-attack", external_id: t.id, url: `https://attack.mitre.org/techniques/${t.id.replace(".", "/")}/` }],
    }));

    const kinds = [c.seen.some((s) => s.bad) && "indicator", c.flaws.some((f) => !f.malware) && "vulnerability", c.flaws.some((f) => f.malware) && "malware"].filter(Boolean);
    const sentinel = { type: "identity", spec_version: "2.1", id: SENTINEL, created: "2026-12-25T00:00:00.000Z", modified: "2026-12-25T00:00:00.000Z", name: "Sentinel AI", description: "An automatic check. No person reviewed it.", identity_class: "system" };
    const report = own("report", {
        name: `${c.kind}: ${c.subject}`.slice(0, 250), description: words(c), report_types: kinds.length ? kinds : ["observed-data"], published: checked,
        ...(c.verdict && { labels: [`sentinel-verdict-${c.verdict.toLowerCase()}`] }),
        object_refs: out.length ? out.map((o) => o.id) : [SENTINEL],
    });
    return { type: "bundle", id: `bundle--${uuid()}`, objects: [sentinel, report, ...out] };
}
