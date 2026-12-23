// Every page and how to load it. Each page is its own file, fetched on first use
// or as soon as someone points at its link.

import { lazy } from "react";
import { NAV_FOOTER, NAV_GROUPS } from "./components/Sidebar/navigation";
import { homeName } from "./site";

const LOAD = {
    "/": () => import("./pages/CommandCenter"),
    "/scanner": () => import("./pages/ThreatScanner"),
    "/forensics": () => import("./pages/ForensicsLab"),
    "/email": () => import("./pages/EmailAnalyzer"),
    "/osint": () => import("./pages/OsintRecon"),
    "/intelligence": () => import("./pages/Intelligence"),
    "/history": () => import("./pages/History"),
    "/learn": () => import("./pages/Learn"),
    "/settings": () => import("./pages/Settings"),
    "/about": () => import("./pages/About"),
    "/workspace": () => import("./pages/Workspace"),
    "/breach": () => import("./pages/Workspace/BreachMonitor"),
    "/typosquat": () => import("./pages/Workspace/TyposquatWatchdog"),
    "/cve": () => import("./pages/Workspace/CVEPulse"),
    "/deps": () => import("./pages/Workspace/DependencyRisk"),
    "/ctwatch": () => import("./pages/Workspace/CTWatch"),
    "/cmdcheck": () => import("./pages/Workspace/CommandCheck"),
    "/workflows": () => import("./pages/Workspace/WorkflowAudit"),
    "/secrets": () => import("./pages/Workspace/SecretScanner"),
    "/qrscanner": () => import("./pages/Workspace/QRSafeScanner"),
    "/score": () => import("./pages/Workspace/SentinelScore"),
    "/dashboard": () => import("./pages/PersonalDashboard"),
    "/easy": () => import("./pages/EasyCheck"),
};

// The second website has its own home. Its other pages are the same tools in another frame.
const loadHome2 = () => import("./pages/DashboardTwo");
const Home2 = lazy(loadHome2);

export const ROUTES = Object.fromEntries(Object.entries(LOAD).map(([path, load]) => [path, lazy(load)]));

/** The pages of each website. Only the home differs: a tool is one page, dressed by its website. */
export const PAGES = { 1: ROUTES, 2: { ...ROUTES, "/": Home2 } };

/** Fetches a page ahead of the click. A failure is ignored: the click tries again. */
export function prefetch(path, site) {
    (site === 2 && path === "/" ? loadHome2 : LOAD[path])?.().catch(() => {});
}

const NAMES = Object.fromEntries([...NAV_GROUPS.flatMap((g) => g.pages), ...NAV_FOOTER].map((p) => [p.path, p.label]));

export function titleOf(path, site = 1) {
    const name = path === "/" ? homeName(site) : NAMES[path];
    return `${name ?? "Page not found"} | Sentinel AI`;
}
