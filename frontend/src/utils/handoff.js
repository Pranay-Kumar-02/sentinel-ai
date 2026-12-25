// Passes something typed or dropped in the Command Center or the search field to the tool that
// checks it. Kept in memory only, so it never lands in the address bar.

import { useEffect, useRef } from "react";
import { SCAN_TYPES } from "../hooks/useAnalysis";
import { fileScanType } from "./helpers";

const ARRIVED = "sentinel:handoff";
let pending = null;

export function handOff(path, value, type) {
    pending = { path, value, type };
    window.dispatchEvent(new Event(ARRIVED)); // for a tool that is already open
}

/** The same from a place that cannot change the page itself, such as the end of a report. */
export const GO = "sentinel:go";
export function openWith(path, value, type) {
    handOff(path, value, type);
    window.dispatchEvent(new CustomEvent(GO, { detail: path }));
}

/** Runs `onReceive(value, type)` once when something is sent to this tool. */
export function useHandoff(path, onReceive) {
    const receive = useRef(onReceive);
    useEffect(() => { receive.current = onReceive; });
    useEffect(() => {
        function take() {
            if (pending?.path !== path) return;
            const { value, type } = pending;
            pending = null;
            receive.current(value, type);
        }
        take();
        window.addEventListener(ARRIVED, take);
        return () => window.removeEventListener(ARRIVED, take);
    }, [path]);
}

const HEADER = /^(received|from|to|return-path|dkim-signature|authentication-results|message-id|mime-version|delivered-to|reply-to|subject):/gim;
const COMMAND = /^\s*(powershell|pwsh|cmd|mshta|curl|wget|iex|irm|iwr|bash|sh|sudo|npx|msiexec|certutil|rundll32|regsvr32|bitsadmin|osascript)(\.exe)?\s/i;
const LINK = /^(h(tt|xx)ps?:\/\/)?[\w-]+((\.|\[\.\])[\w-]+)+(:\d+)?([/?#]\S*)?$/i;

/** What a pasted text looks like and which tool should check it. */
export function detectInput(text) {
    const t = text.trim();
    if (!t) return null;
    if (/^cve-\d{4}-\d{4,}$/i.test(t)) return { path: "/cve", what: "a CVE number", tool: "CVE Pulse" };
    if ((t.match(HEADER) ?? []).length >= 3) return { path: "/email", what: "email headers", tool: "Email Analyzer" };
    if (/^(https?:\/\/)?(www\.)?github\.com\/[\w.-]+\/[\w.-]+(\/(pull|tree|commit)\/\S+)?\/?$/i.test(t)) return { path: "/repo", what: "a GitHub repository", tool: "Repo Check" };
    if (COMMAND.test(t)) return { path: "/cmdcheck", what: "a command", tool: "Command Check" };
    if (LINK.test(t)) return { path: "/scanner", what: "a link", tool: "Threat Scanner", type: SCAN_TYPES.URL };
    return { path: "/scanner", what: "a message", tool: "Threat Scanner", type: SCAN_TYPES.MESSAGE };
}

export function detectFile(file) {
    return { path: "/scanner", what: file.name, tool: "Threat Scanner", type: fileScanType(file.name) };
}
