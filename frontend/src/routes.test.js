import { expect, it } from "vitest";
import { NAV_FOOTER, NAV_GROUPS } from "./components/Sidebar/navigation";
import { ROUTES, titleOf } from "./routes";

it("has a page and a title for everything in the menu, and nothing hidden", () => {
    const menu = [...NAV_GROUPS.flatMap((g) => g.pages), ...NAV_FOOTER].map((p) => p.path);
    expect(Object.keys(ROUTES).sort()).toEqual(menu.sort());
    expect([titleOf("/"), titleOf("/", 2)]).toEqual(["Command Center | Sentinel AI", "Dashboard 2 | Sentinel AI"]);
    expect(titleOf("/score")).toBe("Sentinel Score | Sentinel AI");
    expect(titleOf("/nope")).toBe("Page not found | Sentinel AI");
});
