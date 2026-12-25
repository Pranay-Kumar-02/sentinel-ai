// @vitest-environment happy-dom
//
// AIReasoning used to return early when `result` was null and only then call
// useEffect. If the same mounted component later received a result, React
// saw more hooks than on the previous render and threw.
import { describe, it, expect, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import AIReasoning from "./AIReasoning";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
});

function render(result) {
    act(() => root.render(createElement(AIReasoning, { result, autoType: false })));
}

describe("AIReasoning", () => {
    it("can receive a result after first rendering without one", () => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);

        render(null);
        expect(container.textContent).toBe("");

        expect(() => render({
            llm_analysis: { ai_analysis: { explanation: "Credential phishing using a fake login page." } },
        })).not.toThrow();
        expect(container.textContent).toContain("Credential phishing");

        render(null);
        expect(container.textContent).toBe("");
    });

    it.each([
        ["SAFE", /Both models saw no scam/],
        ["DANGEROUS", /its answer counts/],
    ])("says that a second model was asked (%s)", (verdict, words) => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        const ai = { ai_status: "ok", explanation: "Because.", model_used: "m" };

        render({ ai_analysis: ai });
        expect(container.textContent).not.toMatch(/second/);
        render({ ai_analysis: { ...ai, second_opinion: { first_verdict: "SAFE", second_verdict: verdict } } });
        expect(container.textContent).toMatch(words);
    });
});
