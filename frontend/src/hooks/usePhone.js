import { useSyncExternalStore } from "react";

const media = () => (typeof window === "undefined" ? null : window.matchMedia?.("(max-width: 1000px)") ?? null);
const subscribe = (cb) => { const m = media(); m?.addEventListener("change", cb); return () => m?.removeEventListener("change", cb); };

/** True on the one-column layout, the same width as in nightside.css. */
export const usePhone = () => useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false);
