// Two websites in one app: the first at /, the second at /2. They share the tools, the
// scoring and the saved checks. Everything a visitor sees, the addresses included, is separate.

import { createContext, useContext } from "react";

export const Site = createContext(1);
export const useSite = () => useContext(Site);

/** Which website an address belongs to, and the page inside it. */
export function readAddress(pathname) {
    if (pathname === "/dashboard-2") return { site: 2, path: "/" }; // its address before it became a website
    const second = /^\/2(\/.*)?$/.exec(pathname);
    if (!second) return { site: 1, path: pathname };
    return { site: 2, path: second[1] || "/" };
}

export const addressOf = (site, path) => (site === 2 ? `/2${path === "/" ? "" : path}` : path);

export const homeName = (site) => (site === 2 ? "Dashboard 2" : "Command Center");
