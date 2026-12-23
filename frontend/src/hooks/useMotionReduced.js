// Reduced motion: on when the operating system asks for it or when the person
// turns it on in Settings. Canvas and timer effects read the hook; Framer
// Motion and CSS animations are switched off by applyReducedMotion().

import { useSyncExternalStore } from "react";
import { MotionGlobalConfig } from "framer-motion";
import { STORAGE_KEYS, useReducedMotionPref } from "./useLocalStorage";

const QUERY = "(prefers-reduced-motion: reduce)";
const media = () => (typeof window === "undefined" ? null : window.matchMedia?.(QUERY) ?? null);
const systemReduced = () => media()?.matches ?? false;

function subscribe(onChange) {
    const m = media();
    m?.addEventListener("change", onChange);
    return () => m?.removeEventListener("change", onChange);
}

/** True when the operating system asks for less motion. */
export function useSystemReducedMotion() {
    return useSyncExternalStore(subscribe, systemReduced, () => false);
}

export function useMotionReduced() {
    const [pref] = useReducedMotionPref();
    const system = useSystemReducedMotion();
    return Boolean(pref) || system;
}

/** The same answer without a component, for use before the first render. */
export function isMotionReduced() {
    if (systemReduced()) return true;
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEYS.REDUCED_MOTION) ?? "false") === true;
    } catch {
        return false;
    }
}

export function applyReducedMotion(reduced) {
    MotionGlobalConfig.skipAnimations = reduced;
    document.documentElement.classList.toggle("reduce-motion", reduced);
}
