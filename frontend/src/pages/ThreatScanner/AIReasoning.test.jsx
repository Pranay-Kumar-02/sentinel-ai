// @vitest-environment happy-dom
//
// AIReasoning used to return early when `result` was null and only then call
// useEffect. If the same mounted component later received a result, React
// saw more hooks than on the previous render and threw.
import { describe, it, expect, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import AIReasoning from "./AIReasoning";
import { ThemeProvider } from "../../context/ThemeContext";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
});

function render(result) {
    const tree = createElement(ThemeProvider, null,
        createElement(AIReasoning, { result, autoType: false }));
    act(() => root.render(tree));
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
});
