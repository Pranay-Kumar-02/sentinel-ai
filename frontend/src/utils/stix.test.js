// The STIX file must be right and must not claim more than was found. All nine kinds of report
// were also checked with the official validator and imported with MISP's converter (docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md).
import { expect, test } from "vitest";
import { certificateCase, commandCase, dependencyCase, domainCase, lookalikeCase, observable, scanCase, workflowCase } from "./caseReport";
import { toStix } from "./stix";

const finding = (more) => ({ id: "F-1", category: "reputation", title: "Listed", entity: "http://example.com/bill", severity: "high", confidence: "high", confidence_reason: "curated blocklist", source: "Google Safe Browsing", source_url: "https://example.org/x", explanation: "Google lists it.", recommendation: "Do not open it.", ...more });
const scan = (findings = [], sources = []) => ({
    master_verdict: "DANGEROUS",
    llm_analysis: { summary: { verdict: "DANGEROUS", analysis_mode: "rules_only", ai_status: "not_configured" }, findings: [], auto_extracted: { urls: ["http://example.com/bill"], emails: [], phone_numbers: ["9000000000"] } },
    osint_results: [{ url_analyzed: "http://example.com/bill", domain: "example.com", ip: "192.0.2.7", findings, sources }],
});
const of = (bundle, type) => bundle.objects.filter((o) => o.type === type);
const whole = (bundle) => { const ids = new Set(bundle.objects.map((o) => o.id)); for (const o of bundle.objects) for (const id of [o.source_ref, o.target_ref, o.created_by_ref, ...(o.object_refs ?? [])].filter(Boolean)) expect(ids.has(id), id).toBe(true); };

test("an address, a file and a package get the same ID as in OASIS's own library", async () => {
    const b = await toStix(scanCase(scan()));
    expect(of(b, "url")[0].id).toBe("url--64e79228-9312-51c9-8c4d-d25e011b244b");
    const f = await toStix(scanCase({ ...scan(), forensics: { filename: "notiz ü.png", extracted_text: "x" } }, { sha256: "ab".repeat(32) }));
    expect(of(f, "file")[0].id).toBe("file--ce80b58e-70d1-57ab-a301-3b6053df027a");
    const d = await toStix(dependencyCase(deps(), "t"));
    expect(of(d, "software")[0].id).toBe("software--fdcdd29b-3ea5-522d-acda-d69c12de0c24");
});

test("an address is only seen, unless an outside source lists it", async () => {
    const seen = await toStix(scanCase(scan()));
    expect(of(seen, "indicator")).toHaveLength(0);
    whole(seen);
    // One engine of many is too weak, and our own rules never make an address an indicator.
    for (const weak of [finding({ severity: "medium", confidence: "low", source: "VirusTotal" }), finding({ category: "impersonation", source: "Sentinel look-alike analysis" })]) expect(of(await toStix(scanCase(scan([weak]))), "indicator")).toHaveLength(0);
    const listed = await toStix(scanCase(scan([finding()])));
    expect(of(listed, "indicator").map((i) => i.pattern)).toEqual(["[url:value = 'http://example.com/bill']"]);
    expect(of(listed, "report")[0].report_types).toEqual(["indicator"]);
    whole(listed);
});

test("nothing is called unlisted when no source was asked", () => {
    const known = (r) => scanCase(r).seen.find((s) => s.type === "url").known;
    expect(known(scan())).toBeUndefined();
    expect(known(scan([], [{ source: "VirusTotal", status: "unavailable" }, { source: "Google Safe Browsing", status: "ok" }]))).toBe("Not listed by Google Safe Browsing at the time of the check");
    expect(known(scan([finding({ title: "1 antivirus engine(s) flag this URL as malicious", severity: "medium", confidence: "low" })], [{ source: "VirusTotal", status: "ok" }]))).toContain("1 antivirus engine");
});

test("the checked text and the person who got an email stay out of the file", async () => {
    const result = { ...scan(), email_forensics: { parsed_headers: { from: '"Bank" <service@example.com>', to: "Victim <victim@example.org>", reply_to: "help@example.net", subject: "Locked" }, sender_domain: "example.com", findings: [], authentication: { spf: { status: "fail" } } } };
    result.llm_analysis.auto_extracted.emails = ["victim@example.org"];
    const text = JSON.stringify(await toStix(scanCase(result, { input: "SECRET BODY for victim@example.org" })));
    expect(text).toContain("service@example.com");
    expect(text).not.toMatch(/victim|SECRET BODY/i);
});

test("addresses are recognised, written back to their real form, and quoted safely", async () => {
    expect(observable("hxxps://a[.]example[.]com/x")).toEqual({ type: "url", value: "https://a.example.com/x" });
    expect(["192.0.2.7", "2001:db8::1", "a@example.com", "Example.COM", "999.1.1.1", "12:30", "word", ""].map((x) => observable(x)?.type ?? null)).toEqual(["ipv4-addr", "ipv6-addr", "email-addr", "domain-name", null, null, null, null]);
    const b = await toStix(scanCase(scan([finding()])));
    expect(b.objects.every((o) => o.type === "identity" || o.object_marking_refs?.length === 1)).toBe(true);
    const r = scanCase(scan([finding()]));
    r.seen[0].value = "http://example.com/it's\\x";
    expect(of(await toStix(r), "indicator")[0].pattern).toBe("[url:value = 'http://example.com/it\\'s\\\\x']");
});

function deps() {
    const v = (id, more) => ({ id, cve: id.startsWith("CVE") ? id : null, summary: "Text", url: "https://osv.dev/x", malware: false, fixed_versions: ["2.20.0"], cvss: { score: 7 }, package: { name: "requests", version: "2.19.0", ecosystem: "PyPI" }, priority: { tier: "act", reasons: [{ text: "Used in attacks" }] }, ...more });
    return { items: [v("CVE-2018-18074"), v("MAL-2026-1", { malware: true, package: { name: "evil", version: "1.0", ecosystem: "npm" } })], actions: [], notes: [], format: "requirements.txt", source: "OSV.dev", limitations: "Known flaws only.", vulnerabilities: 2, vulnerable_packages: 2, packages_checked: 2 };
}

test("flaws, malware, names and commands become the right kind of object", async () => {
    const d = await toStix(dependencyCase(deps(), "t"));
    expect([of(d, "vulnerability")[0].name, of(d, "malware")[0].name]).toEqual(["CVE-2018-18074", "Malicious package evil"]);
    whole(d);
    const l = await toStix(lookalikeCase({ original_domain: "example.com", total_permutations: 9, registered: [{ domain: "examp1e.com", live: true }] }, "t"));
    expect([of(l, "domain-name")[0].value, of(l, "indicator").length]).toEqual(["examp1e.com", 0]);
    const ct = certificateCase({ brand: "example", items: [{ site: "example-login.com", status: "investigate", signals: [] }, { site: "example.com", status: "official", signals: [] }], certificates_found: 2, limitations: [] }, "t");
    expect(ct.seen.map((s) => s.value)).toEqual(["example-login.com"]);
    const sum = (more) => certificateCase({ brand: "example", items: [], certificates_found: 0, limitations: [], ...more }, "t").summary;
    expect([ct.summary, sum({ completeness: "names_only", names_tried: 377 }), sum({ completeness: "incomplete" })]).toEqual(["2 valid certificates found.", "The certificate search did not answer. 377 likely names looked up in DNS instead.", "0 valid certificates found before the search stopped."]);
    const c = await toStix(commandCase({ verdict: "DANGEROUS", summary: "s", findings: [], decoded_layers: [], limitations: "l", indicators: { urls: ["hxxps://verify[.]example[.]invalid/a"], hosts: [], ips: [] } }, "iwr https://verify.example.invalid/a", "t"));
    expect([of(c, "url")[0].value, of(c, "indicator").length]).toEqual(["https://verify.example.invalid/a", 0]);
    const ran = (advice, list) => commandCase({ verdict: "DANGEROUS", summary: "s", findings: [{}], advice, decoded_layers: [], limitations: "l" }, "x", "t", list).steps;
    expect([ran("Do not run it.", ["Go offline."]), ran("", [])]).toEqual([["Do not run it.", "If you already ran it: Go offline."], []]);
    // A report without any address is still a whole file.
    const w = await toStix(workflowCase({ label: "ci.yml", sent: [{}], files: [{}], counts: { high: 0, medium: 0, low: 0 }, findings: [], errors: [], limitations: "l" }, "t"));
    expect(w.objects.map((o) => o.type)).toEqual(["identity", "report"]);
    whole(w);
});

test("a technique from the AI model says so and carries the lowest confidence", async () => {
    const r = scan();
    r.llm_analysis.mitre_techniques = [{ id: "T1566.002", name: "Spearphishing Link" }];
    const [t] = of(await toStix(scanCase(r)), "attack-pattern");
    expect([t.confidence, t.external_references[0].url]).toEqual([15, "https://attack.mitre.org/techniques/T1566/002/"]);
    expect(t.description).toMatch(/AI model/);
});

test("a domain keeps its address and the day it was registered", async () => {
    const c = domainCase({ url_analyzed: "example.com", domain: "example.com", ip: "192.0.2.7", overall_verdict: "SAFE", confidence: 60, whois: { created: "1995-08-14T04:00:00Z" }, findings: [], sources: [] });
    expect(c.facts).toContainEqual(["Registered", "14 Aug 1995"]);
    expect(of(await toStix(c), "relationship").map((r) => r.relationship_type)).toEqual(["resolves-to"]);
});
