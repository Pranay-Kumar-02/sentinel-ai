// What the scene shows, in words: every part of it that stands for something real says so.

import { useEffect, useState } from "react";
import { DAYS } from "./world/days";

const clock = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

/** Beside the Earth in the opening panel. */
export function EarthNote() {
    const [now, setNow] = useState(clock);
    useEffect(() => { const t = setInterval(() => setNow(clock()), 10_000); return () => clearInterval(t); }, []);
    return <p className="d3-note d3-clock">Day, night and stars as they are at {now} UTC</p>;
}

/** Beside the film that stands in for the live Earth. able: the browser can draw, but the scene gave up. */
export function FilmNote({ able }) {
    return <p className="d3-note d3-clock">{able ? "The live Earth stopped on this device, so this is a film. Switch Motion off and on to try again."
        : "Your browser has its 3D graphics turned off, so this is a film. Close the browser fully and open it again to see the live Earth."}</p>;
}

/** Why cells are missing from the shield. */
export function GapNote({ told, count }) {
    let words = "CISA’s list has not answered, so these gaps are only an example.";
    if (told) words = count === 0 ? "None of this week’s new flaws is known to be used in attacks, so the shield has no gap."
        : count > 7 ? `The gaps stand for the ${count} new flaws already used in attacks, from CISA KEV. Seven are drawn.`
        : `${count === 1 ? "The gap is the one" : `The ${count} gaps are the`} new flaw${count === 1 ? "" : "s"} already used in attacks, from CISA KEV.`;
    return <p className="d3-note">{words}</p>;
}

/** What the lights on the ring are. */
export function DaysNote({ days }) {
    const lit = days.filter((n) => n > 0).length, all = days.reduce((a, b) => a + b, 0);
    return <p className="d3-note">{lit === 0 ? `The ring is the last ${DAYS} days. A day lights up when you check something.`
        : `The ring is the last ${DAYS} days. ${lit === 1 ? "One is lit" : `${lit} are lit`}: ${all === 1 ? "one check" : `${all} checks`} in this browser.`}</p>;
}
