// The app's menu. The top bar, the phone bar and the tool lists all read it, so
// every page has one name and one place.

import { GraduationCap, Info, Scale, Settings, Smartphone, UserRound, Wrench } from "lucide-react";

// `icon` is a 24 px path. `tab` is the shorter name used in the row of tools.
export const NAV_GROUPS = [
    { id: "watch", label: "Watch", icon: "M3 17a11 11 0 0 1 18 0M12 6v2M5 9l1.5 1.5M19 9l-1.5 1.5", pages: [{ path: "/", label: "Command Center" }] },
    {
        id: "analyse", label: "Analyse", icon: "M4 5h16M4 10h10M4 15h7M15 15.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0", pages: [
            { path: "/scanner", label: "Threat Scanner", tab: "Message or link", desc: "Messages, links and files" },
            { path: "/email", label: "Email Analyzer", tab: "Email", desc: "Sender checks from email headers" },
            { path: "/forensics", label: "Forensics Lab", tab: "File", desc: "Screenshots, PDFs and images" },
            { path: "/qrscanner", label: "QR Safe Scanner", tab: "QR code", desc: "See where a code leads before opening it" },
            { path: "/cmdcheck", label: "Command Check", tab: "Command", desc: "What a pasted command would do" },
            { path: "/easy", label: "Is This Safe?", tab: "Is this safe?", desc: "A plain answer, read aloud if you like" },
        ],
    },
    {
        id: "recon", label: "Recon", icon: "M12 3v5M12 8 5 14M12 8l7 6M3.5 14h3v4h-3zM17.5 14h3v4h-3zM10.5 14h3v4h-3zM12 8v6", pages: [
            { path: "/osint", label: "OSINT Recon", tab: "Domain or IP", desc: "Public records for a domain or IP" },
            { path: "/typosquat", label: "Look-alike Domains", tab: "Look-alike domains", desc: "Domains that imitate yours" },
            { path: "/ctwatch", label: "Certificate Watch", tab: "Certificates", desc: "New certificates using your name" },
            { path: "/breach", label: "Breach Monitor", tab: "Breaches", desc: "Known breaches for an email" },
        ],
    },
    {
        id: "exposure", label: "Exposure", icon: "M12 4 21 20H3zM12 10v4M12 17v.1", pages: [
            { path: "/intelligence", label: "Live Threats", tab: "Live threats", desc: "Real attacks, live on a globe" },
            { path: "/cve", label: "CVE Pulse", tab: "Vulnerabilities", desc: "Which flaws attackers use now" },
            { path: "/repo", label: "Repo Check", tab: "Repository", desc: "What a repository runs when you open it" },
            { path: "/deps", label: "Dependency Risk", tab: "Dependencies", desc: "Which packages to update first" },
            { path: "/workflows", label: "Workflow Audit", tab: "Workflows", desc: "Risky GitHub Actions settings" },
            { path: "/secrets", label: "Secret Scanner", tab: "Secrets", desc: "Leaked keys in code or text" },
        ],
    },
    {
        id: "records", label: "Records", icon: "M5 4h14v16H5zM8 9h8M8 13h8M8 17h5", pages: [
            { path: "/incident", label: "Incident Clock", tab: "Incident clock", desc: "Who to tell after a break-in, and by when" },
            { path: "/history", label: "Scan History", tab: "History", desc: "Everything checked in this browser" },
            { path: "/dashboard", label: "Personal Dashboard", tab: "Dashboard", desc: "Scans, passwords and browser safety" },
            { path: "/score", label: "Sentinel Score", tab: "Score", desc: "Your habits, with every point explained" },
        ],
    },
];

export const NAV_FOOTER = [
    { path: "/workspace", label: "All tools", icon: Wrench },
    { path: "/app", label: "Phone app", icon: Smartphone },
    { path: "/learn", label: "Learn", icon: GraduationCap },
    { path: "/settings", label: "Settings", icon: Settings },
    { path: "/about", label: "About", icon: Info },
    { path: "/developer", label: "Developer", icon: UserRound },
    { path: "/privacy", label: "Privacy and terms", icon: Scale },
];

/** The mode a page belongs to, or null for the pages in the More menu. */
export function modeOf(path) {
    return NAV_GROUPS.find((g) => g.pages.some((p) => p.path === path)) ?? null;
}
