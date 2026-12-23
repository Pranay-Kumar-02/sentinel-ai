import { useLayoutEffect, useRef, useState } from "react";

/** [ref, { width, height }] of an element, kept up to date. */
export function useSize() {
    const ref = useRef(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const read = () => setSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight }));
        read();
        const watch = new ResizeObserver(read);
        watch.observe(el);
        return () => watch.disconnect();
    }, []);
    return [ref, size];
}
