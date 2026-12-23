// A mark in a chart leads to its row in the list below.

export const ASKED = "sentinel:flaw";

/** Bring one flaw on this page into view and open it. */
export function showFlaw(key) {
    window.dispatchEvent(new CustomEvent(ASKED, { detail: key })); // its group may have to unfold first
    requestAnimationFrame(() => {
        const row = document.getElementById(key);
        row?.scrollIntoView({ block: "start" });
        const button = row?.querySelector("button");
        button?.focus({ preventScroll: true });
        if (button?.getAttribute("aria-expanded") === "false") button.click();
    });
}
