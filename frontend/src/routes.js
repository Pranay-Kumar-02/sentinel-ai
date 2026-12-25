// Every page and how to load it. Each page is its own file, fetched on first use
// or as soon as someone points at its link.

import { lazy } from "react";
import { NAV_FOOTER, NAV_GROUPS } from "./components/Sidebar/navigation";
import { isMotionReduced } from "./hooks/useMotionReduced";

/** The home page with its 3D engine, which would otherwise be asked for only once the page stands. */
function home() {
    if (!isMotionReduced() && "WebGL2RenderingContext" in window) import("./pages/CommandCenter/world/stage").catch(() => {});
    return import("./pages/CommandCenter");
}

const LOAD = {
    "/": home,
    "/scanner": () => import("./pages/ThreatScanner"),
    "/forensics": () => import("./pages/ForensicsLab"),
    "/email": () => import("./pages/EmailAnalyzer"),
    "/osint": () => import("./pages/OsintRecon"),
    "/intelligence": () => import("./pages/Intelligence"),
    "/incident": () => import("./pages/IncidentClock"),
    "/history": () => import("./pages/History"),
    "/learn": () => import("./pages/Learn"),
    "/settings": () => import("./pages/Settings"),
    "/about": () => import("./pages/About"),
    "/developer": () => import("./pages/Developer"),
    "/workspace": () => import("./pages/Workspace"),
    "/breach": () => import("./pages/Workspace/BreachMonitor"),
    "/typosquat": () => import("./pages/Workspace/TyposquatWatchdog"),
    "/cve": () => import("./pages/Workspace/CVEPulse"),
    "/deps": () => import("./pages/Workspace/DependencyRisk"),
    "/ctwatch": () => import("./pages/Workspace/CTWatch"),
    "/cmdcheck": () => import("./pages/Workspace/CommandCheck"),
    "/repo": () => import("./pages/Workspace/RepoCheck"),
    "/workflows": () => import("./pages/Workspace/WorkflowAudit"),
    "/secrets": () => import("./pages/Workspace/SecretScanner"),
    "/qrscanner": () => import("./pages/Workspace/QRSafeScanner"),
    "/score": () => import("./pages/Workspace/SentinelScore"),
    "/dashboard": () => import("./pages/PersonalDashboard"),
    "/easy": () => import("./pages/EasyCheck"),
    "/app": () => import("./pages/PhoneApp"),
    "/privacy": () => import("./pages/Privacy"),
};

export const ROUTES = Object.fromEntries(Object.entries(LOAD).map(([path, load]) => [path, lazy(load)]));

/** Fetches a page ahead of the click. A failure is ignored: the click tries again. */
export function prefetch(path) {
    LOAD[path]?.().catch(() => {});
}

const NAMES = Object.fromEntries([...NAV_GROUPS.flatMap((g) => g.pages), ...NAV_FOOTER].map((p) => [p.path, p.label]));

export function titleOf(path) {
    return `${NAMES[path] ?? "Page not found"} | Sentinel AI`;
}
