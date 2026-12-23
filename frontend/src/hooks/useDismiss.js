// Closes a menu when the person presses outside it or hits Escape. The menus in
// the top bar can't use a full-screen backdrop: the bar's blur filter makes it
// the containing block, so a "fixed" backdrop only covers the bar itself.

import { useEffect, useRef } from "react";

/** Returns a ref for the element that holds the button and its menu. */
export function useDismiss(open, setOpen) {
    const ref = useRef(null);
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e) => {
            if (!ref.current?.contains(e.target)) setOpen(false);
        };
        const onKeyDown = (e) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("pointerdown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [open, setOpen]);
    return ref;
}
