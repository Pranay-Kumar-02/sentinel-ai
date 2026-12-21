// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import FindingsPanel from "./FindingsPanel";
import { ThemeProvider } from "../../context/ThemeContext";
import { formatRetrieved } from "../../utils/time";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container;
afterEach(() => { act(() => root?.unmount()); container?.remove(); });

function render(props) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(createElement(ThemeProvider, null, createElement(FindingsPanel, props))));
    return container;
}

const finding = (over = {}) => ({
    id: "F-1", category: "reputation", title: "2 engines flag this URL", entity: "http://x.example",
    severity: "medium", confidence: "low", confidence_reason: "only 2 of 90 engines",
    source: "VirusTotal", source_url: "https://www.virustotal.com/gui/url/abc",
    retrieved_at: new Date().toISOString(), explanation: "Weak signal.", recommendation: "Look for corroboration.",
    limitations: "Stale scans.", false_positive_notes: "Common on popular sites.", evidence: {}, ...over,
});

describe("FindingsPanel", () => {
    it("shows severity and confidence separately, with source link and reason", () => {
        const el = render({ findings: [finding()], sources: [{ source: "VirusTotal", status: "ok" }] });
        expect(el.textContent).toContain("Severity: medium");
        expect(el.textContent).toContain("Confidence: low");
        expect(el.textContent).toContain("only 2 of 90 engines");
        const a = el.querySelector("a");
        expect(a.getAttribute("href")).toBe("https://www.virustotal.com/gui/url/abc");
        expect(a.getAttribute("rel")).toContain("noopener");
    });

    it("orders by severity and never links non-https sources", () => {
        const el = render({
            findings: [
                finding({ id: "F-low", severity: "low", title: "Low one" }),
                finding({ id: "F-high", severity: "high", title: "High one", source_url: "javascript:alert(1)" }),
            ],
            sources: [],
        });
        const titles = [...el.querySelectorAll("article")].map((n) => n.getAttribute("aria-label"));
        expect(titles).toEqual(["High one", "Low one"]);
        expect([...el.querySelectorAll("a")].some((a) => a.href.startsWith("javascript:"))).toBe(false);
    });

    it("does not call an incomplete scan safe", () => {
        const el = render({
            findings: [],
            sources: [{ source: "VirusTotal", status: "not_configured" }, { source: "RDAP", status: "ok" }],
        });
        expect(el.textContent).toContain("1 of 2 sources checked");
        expect(el.textContent).toContain("not proof the target is safe");
        expect(el.textContent).toContain("VirusTotal: not configured");
    });

    it("renders nothing for responses without the evidence model", () => {
        expect(render({ findings: undefined }).textContent).toBe("");
    });
});

describe("formatRetrieved", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    it("describes recency", () => {
        expect(formatRetrieved("2026-12-21T11:59:50Z", now)).toBe("just now");
        expect(formatRetrieved("2026-12-21T11:15:00Z", now)).toBe("45 min ago");
        expect(formatRetrieved("2026-12-20T12:00:00Z", now)).toBe("24 h ago");
        expect(formatRetrieved("2026-11-01T00:00:00Z", now)).toBe("2026-11-01");
        expect(formatRetrieved("nope", now)).toBe("time unknown");
    });
});
