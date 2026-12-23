// @vitest-environment happy-dom
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import FlawList from "./FlawList";
import { FlawRecord } from "./Flaw";

const cve = {
    id: "CVE-2026-1", description: "A flaw.", published: "2026-12-17T16:18:20.400", last_modified: "2026-12-18T00:00:00.000", status: "Analyzed", score: 9.5, severity: "CRITICAL",
    cvss: { version: "4.0", scored_by: "CNA", attack_vector: "ADJACENT_NETWORK", attack_complexity: "LOW", privileges: "NONE", user_interaction: "NONE", confidentiality: "HIGH", integrity: "LOW", availability: "NONE" },
    cwes: ["CWE-184", "CWE-184"], affected_software: [{ vendor: "acme_corp", product: "gate", version: "2.1" }, { vendor: "acme_corp", product: "gate", version: "2.1" }],
    references: [{ url: "https://vendor.example/advisory" }, { url: "javascript:alert(1)" }], url: "https://nvd.nist.gov/vuln/detail/CVE-2026-1",
    priority: { tier: "act", reasons: [{ text: "Exploited in the wild", source: "CISA KEV", date: "2026-12-17" }], kev: { name: "Acme Gate Flaw", date_added: "2026-12-17", due_date: "2026-12-20", required_action: "Apply updates.", ransomware: "Known" }, epss: { score: 0.99999, percentile: 0.875, date: "2026-12-22" }, ssvc: { exploitation: "active", automatable: "no", technical_impact: "total", assessed_at: "2026-12-17" } },
};
const html = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

it("keeps every field of the record", () => {
    const text = html(createElement(FlawRecord, { cve }));
    for (const x of ["A flaw.", "Exploited in the wild", "2026-12-20", "Used in known campaigns", "99.9%", "87.5%", "active", "total", "Apply updates.", "Adjacent network", "High", "Analyzed", "CWE-184", "CNA", "acme corp gate 2.1", "vendor.example/advisory", "NVD record"]) expect(text).toContain(x);
    expect(text.match(/acme corp gate/g)).toHaveLength(1);
    expect(renderToStaticMarkup(createElement(FlawRecord, { cve }))).not.toContain("javascript:");
});
it("groups by urgency and never shows a missing score as zero", () => {
    const text = html(createElement(FlawList, { cves: [{ id: "CVE-2020-2", score: null, priority: { tier: "track", reasons: [{ text: "No evidence" }], epss: null } }, cve] }));
    expect(text.indexOf("Act now")).toBeLessThan(text.indexOf("Track 1"));
    expect(text).toMatch(/– No score .*CVE-2020-2.*No attack forecast/);
});
