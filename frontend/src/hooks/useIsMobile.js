import { useSyncExternalStore } from "react";

function subscribe(onChange) {
    window.addEventListener("resize", onChange);
    return () => window.removeEventListener("resize", onChange);
}

/** True while the window is narrower than `breakpoint`, which may change between renders. */
export function useIsMobile(breakpoint = 768) {
    return useSyncExternalStore(subscribe, () => window.innerWidth < breakpoint, () => false);
}

export default useIsMobile;
