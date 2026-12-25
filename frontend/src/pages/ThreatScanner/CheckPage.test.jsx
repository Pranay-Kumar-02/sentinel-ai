// @vitest-environment happy-dom
// The email and file pages share one report. These tests keep every part of it.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import EmailAnalyzer from "../EmailAnalyzer";
import ForensicsLab from "../ForensicsLab";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
window.scrollTo = vi.fn();
let root;
const text = () => document.body.textContent;
const mount = (Page) => { root = createRoot(document.body.appendChild(document.createElement("div"))); act(() => root.render(<Page onNavigate={() => {}} />)); };
const send = async () => { await act(async () => { document.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const answer = (body, status = 200) => { globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(body), { status })); };
const type = (value) => act(() => {
    const box = document.querySelector("textarea");
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
});
const choose = (file) => act(() => {
    const picker = document.querySelector("input[type=file]");
    Object.defineProperty(picker, "files", { value: [file], configurable: true });
    picker.dispatchEvent(new Event("change", { bubbles: true }));
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

describe("Email Analyzer", () => {
    it("shows the route, the parties, the proof and the headers", async () => {
        answer({
            master_verdict: "DANGEROUS", osint_results: [],
            email_forensics: {
                sender_domain: "paypal.com",
                parsed_headers: { subject: "Urgent", to: "me@me.example", reply_to: "x@paypa1.example", message_id: "<a1>", x_mailer: "BulkMail 2" },
                display_name_analysis: { display_name: "PayPal Security", email_address: "security@paypal.com" },
                hop_chain: [
                    { raw: "x; Tue, 22 Dec 2026 09:02:10 +0000", by_host: "relay.bulk.example", from_host: "localhost", ip: "192.0.2.99", protocol: "SMTP" },
                    { raw: "y; Tue, 22 Dec 2026 09:14:28 +0000", by_host: "mx.me.example", from_host: "relay.bulk.example", ip: "203.0.113.45", protocol: "ESMTP" },
                ],
                authentication: {
                    receiver: "mx.me.example", spf: { status: "fail", detail: "SPF fail for bulk.example", source: "mx.me.example" }, dkim: { status: "none", signatures: [] }, dmarc: { status: "fail" },
                    domain_policy: { spf: { domain: "bulk.example", status: "missing" }, dmarc: { domain: "paypal.com", status: "present", policy: "reject", record: "v=DMARC1; p=reject" } },
                },
                geo_location: { city: "Paris", country: "France", isp: "Some Host", is_hosting: true }, originating_ip: "192.0.2.99", risk_score: 55,
                findings: [{ id: "F1", title: "Message failed DMARC", severity: "high", confidence: "high", entity: "paypal.com", explanation: "Not proved.", recommendation: "Do not reply.", source: "mx" }],
            },
        });
        mount(EmailAnalyzer);
        type("From: security@paypal.com\n\nhello");
        await send();
        expect(fetch.mock.calls[0][0]).toMatch(/\/analyze\/email$/);
        for (const words of ["Dangerous. Message failed DMARC.", "relay.bulk.example", "09:14:28 UTC, 12 min 18 s later", "192.0.2.99", "ESMTP", "Your mail server is mx.me.example", "bulk.example", "paypa1.example", "Not the domain it says it is from", "rejected", "SPF: Fail", "DKIM: None", "DMARC: Fail", "SPF fail for bulk.example", "v=DMARC1; p=reject", "bulk.example publishes no record", "Urgent", "BulkMail 2", "Paris, France", "Some Host", "Hosting company", "55 of 100", "Do not reply."]) expect(text()).toContain(words);
    });
    it("explains an email that is too long instead of sending it", async () => {
        answer({});
        mount(EmailAnalyzer);
        type("a".repeat(50001));
        await send();
        expect(fetch).not.toHaveBeenCalled();
        expect(text()).toContain("reads up to 50,000");
    });
});

describe("Forensics Lab", () => {
    const letter = new File(["x"], "letter.docx");
    it("sends a Word file to the file reader and shows its facts and the cut", async () => {
        answer({ master_verdict: "UNKNOWN", llm_analysis: null, osint_results: [], forensics: { file_type: "docx", filename: "letter.docx", paragraph_count: 7, extracted_text: "word ".repeat(1000).trim(), char_count: 9000, extracted_urls: ["http://a.example/x"], metadata: { title: "Invoice", author: "Accounts", modified: "2026-12-01" }, file_size_bytes: 2048, ready_for_analysis: true } });
        mount(ForensicsLab);
        choose(letter);
        await send();
        expect(fetch.mock.calls[0][0]).toMatch(/\/forensics\/upload$/);
        for (const words of ["letter.docx", "Word file", "Accounts", "Invoice", "2026-12-01", "Only the first 5,000 of 9,000", "http://a.example/x"]) expect(text()).toContain(words);
    });
    it("accepts a macro file and shows what is inside it", async () => {
        answer({ master_verdict: "DANGEROUS", llm_analysis: null, osint_results: [], error: "x", forensics: { file_type: "docx", filename: "bill.docx", extracted_text: "", ready_for_analysis: false, inspection: { ran: true, limits: ["2 parts of the file could not be read."] },
            findings: [{ id: "F1", title: "A program is packed inside the Word file", severity: "high", confidence: "high", entity: "scan.js", explanation: "A double click starts it.", recommendation: "Do not click on anything.", source: "Sentinel file analysis", limitations: "Judged by the name.", evidence: { items: ["scan.js"], count: 1 } }] } });
        mount(ForensicsLab);
        expect(document.querySelector("input[type=file]").accept).toContain(".docm");
        choose(new File(["x"], "bill.docm"));
        await send();
        for (const words of ["Dangerous. A program is packed inside the Word file.", "Do not click on anything.", "Judged by the name.", "Inside of the file", "1 finding", "2 parts of the file could not be read."]) expect(text()).toContain(words);
        expect(document.querySelector(".ns-places code").textContent).toBe("scan.js");
    });
    it("says when a promise of safety was left out of the AI's words", async () => {
        answer({ master_verdict: "SAFE", osint_results: [], forensics: { file_type: "docx", filename: "letter.docx", extracted_text: "Hello", ready_for_analysis: true, findings: [], inspection: { ran: true, limits: [] } },
            llm_analysis: { findings: [], ai_analysis: { ai_status: "ok", verdict: "SAFE", explanation: "An ordinary letter.", recommended_actions: "", left_out: 2 }, summary: { verdict: "SAFE", analysis_mode: "ai", ai_status: "ok", confidence: 90 } } });
        mount(ForensicsLab);
        choose(letter);
        await send();
        for (const words of ["An ordinary letter.", "2 sentences were left out", "This is not a virus scan.", "Open the file only if you expected it"]) expect(text()).toContain(words);
    });
    it("keeps the file and gives the server's reason when it is refused", async () => {
        answer({ detail: "Unsupported file type." }, 400);
        mount(ForensicsLab);
        choose(letter);
        await send();
        expect(text()).toContain("Unsupported file type. Your file is still here.");
        expect(document.querySelector(".scan-file b").textContent).toBe("letter.docx");
    });
});
