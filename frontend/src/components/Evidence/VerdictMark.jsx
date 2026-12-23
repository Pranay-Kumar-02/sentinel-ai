// A verdict's shape. Each has its own outline, so colour is never the only clue.

import { VERDICT } from "./verdicts";

export default function VerdictMark({ verdict, size = 16 }) {
    const v = VERDICT[verdict] ?? VERDICT.UNKNOWN;
    const open = v === VERDICT.UNKNOWN;
    return (
        <svg width={size} height={size} viewBox="-11 -11 22 22" aria-hidden="true">
            <path d={v.d} fill={open ? "none" : v.tone} stroke={open ? v.tone : "none"} strokeWidth="2" />
        </svg>
    );
}
