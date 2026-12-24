// The files of the scene. They are asked for at the same moment as the 3D engine, so
// both travel together, and only once per visit.

import drape from "../../../assets/drape.bin?url";
import studio from "../../../assets/polyhaven/studio.hdr.bin?url";
import color from "../../../assets/polyhaven/floor-color.webp";
import normal from "../../../assets/polyhaven/floor-normal.webp";
import rough from "../../../assets/polyhaven/floor-rough.webp";
import wear from "../../../assets/polyhaven/metal-wear.webp";

let all;

/** One promise of a Blob for each file. */
export function sceneFiles() {
    if (all) return all;
    // The engine itself goes first when the line is slow.
    const get = async (url) => { const r = await fetch(url, { priority: "low" }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.blob(); };
    all = Object.fromEntries(Object.entries({ drape, studio, color, normal, rough, wear }).map(([name, url]) => [name, get(url)]));
    // A failed file is asked for again next time. Whoever waits for it still hears of the failure.
    Object.values(all).forEach((p) => p.catch(() => { all = undefined; }));
    return all;
}
