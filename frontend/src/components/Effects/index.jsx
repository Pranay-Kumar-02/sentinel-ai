// The optional moving background and pointer effects. Loaded only when they are
// switched on in Settings.

import { MotionGlobalConfig } from "framer-motion";
import { useLayoutEffect } from "react";
import { injectKeyframes } from "../../animations/keyframes";
import { CursorProvider } from "../../context/CursorContext";
import Background from "../Background";
import CursorTrail from "../Cursor/CursorTrail";
import SmartCursor from "../Cursor/SmartCursor";

injectKeyframes();

export default function Effects({ pointer, reduced, ...background }) {
    useLayoutEffect(() => { MotionGlobalConfig.skipAnimations = reduced; }, [reduced]);
    return (
        <CursorProvider>
            <Background key={reduced ? "still" : "moving"} {...background} />
            {pointer && !reduced && <CursorTrail />}
            {pointer && !reduced && <SmartCursor />}
        </CursorProvider>
    );
}
