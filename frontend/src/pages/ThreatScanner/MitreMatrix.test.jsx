import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import MitreMatrix from "./MitreMatrix";

it("shows every found technique under its tactic, also for a tactic it does not know", () => {
    const html = renderToStaticMarkup(<MitreMatrix detectedTechniques={[
        { id: "T1566.002", name: "Spearphishing Link", tactics: ["Initial Access"] },
        { id: "T9999", name: "New thing", tactics: ["Stealth"] },
        { id: "T1111", name: "No tactic", tactics: [] },
    ]} />);
    expect(html).toContain("https://attack.mitre.org/techniques/T1566/002/");
    expect(html.match(/data-on="true"/g)).toHaveLength(2);
    expect(html).toContain("<dt>Stealth</dt>");
    expect(html).toContain("No tactic");
});
