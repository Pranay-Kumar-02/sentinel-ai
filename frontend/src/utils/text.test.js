// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { htmlToText, truncate } from "./text";

describe("htmlToText", () => {
    it("keeps the words of an HIBP-style description and drops the markup", () => {
        const html = 'In 2019, <a href="https://example.com" target="_blank">Example</a> suffered a breach of <em>8M</em> accounts.';
        expect(htmlToText(html)).toBe("In 2019, Example suffered a breach of 8M accounts.");
    });

    it("decodes entities to plain characters", () => {
        expect(htmlToText("Tom &amp; Jerry &quot;quoted&quot;")).toBe('Tom & Jerry "quoted"');
    });

    it("returns markup-looking entities as inert text", () => {
        expect(htmlToText("&lt;img src=x onerror=alert(1)&gt;")).toBe("<img src=x onerror=alert(1)>");
    });

    it("never produces elements or runs handlers", () => {
        window.__pwned = false;
        const out = htmlToText('<img src="x" onerror="window.__pwned = true">hello<script>window.__pwned = true</script>');
        expect(out).toBe("hellowindow.__pwned = true");
        expect(window.__pwned).toBe(false);
    });

    it("handles empty input", () => {
        expect(htmlToText(null)).toBe("");
        expect(htmlToText("")).toBe("");
    });
});

describe("truncate", () => {
    it("leaves short text alone and cuts long text with an ellipsis", () => {
        expect(truncate("short", 10)).toBe("short");
        expect(truncate("a".repeat(12), 10)).toBe("a".repeat(10) + "…");
    });
});
