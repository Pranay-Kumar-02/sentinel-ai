// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — LazyThreatMap
// The globe pulls in three.js and react-globe.gl (~1.8 MB of JavaScript).
// Importing it directly put that download in front of the landing page.
// This wrapper reserves the same space and only fetches the globe when the
// section is about to scroll into view.
// ─────────────────────────────────────────────────────────────────────────────

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useTheme } from "../../hooks/useTheme";

const ThreatMap = lazy(() => import("./ThreatMap"));

function Placeholder({ height }) {
    const { colors } = useTheme();
    return (
        <div
            role="img"
            aria-label="Loading global threat map"
            style={{
                height,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--font-mono)",
                fontSize: "0.7rem",
                letterSpacing: "0.12em",
                color: colors.textMuted,
                opacity: 0.7,
            }}
        >
            LOADING THREAT MAP…
        </div>
    );
}

export default function LazyThreatMap(props) {
    const { height = 560 } = props;
    const ref = useRef(null);
    const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");

    useEffect(() => {
        if (visible || !ref.current) return undefined;
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: "400px 0px" },
        );
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, [visible]);

    return (
        <div ref={ref} style={{ minHeight: height }}>
            {visible ? (
                <Suspense fallback={<Placeholder height={height} />}>
                    <ThreatMap {...props} />
                </Suspense>
            ) : (
                <Placeholder height={height} />
            )}
        </div>
    );
}
