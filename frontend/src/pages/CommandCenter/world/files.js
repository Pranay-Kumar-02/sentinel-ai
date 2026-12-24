// The files of the scene. They are asked for at the same moment as the 3D engine, so
// both travel together, and only once per visit. Large screens get finer pictures of the
// Earth afterwards.

import studio from "../../../assets/polyhaven/studio.hdr.bin?url";
import wear from "../../../assets/polyhaven/metal-wear.webp";
import stars from "../../../assets/earth/stars.bin?url";
import day from "../../../assets/earth/day-2k.webp";
import night from "../../../assets/earth/night-2k.webp";
import clouds from "../../../assets/earth/clouds-2k.webp";
import east from "../../../assets/earth/east-2k.webp";
import north from "../../../assets/earth/north-2k.webp";
import water from "../../../assets/earth/water-2k.webp";
import dayFine from "../../../assets/earth/day-4k.webp";
import nightFine from "../../../assets/earth/night-4k.webp";
import cloudsFine from "../../../assets/earth/clouds-4k.webp";
import eastFine from "../../../assets/earth/east-4k.webp";
import northFine from "../../../assets/earth/north-4k.webp";
import waterFine from "../../../assets/earth/water-4k.webp";

const FILES = { studio, wear, stars, day, night, clouds, east, north, water }, asked = {};
const get = async (url) => { const r = await fetch(url, { priority: "low" }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.blob(); };

/** One promise of a Blob for each file. The engine itself goes first when the line is slow. */
export function sceneFiles(names = Object.keys(FILES)) {
    return Object.fromEntries(names.map((name) => {
        if (!asked[name]) {
            asked[name] = get(FILES[name]);
            // A failed file is asked for again next time. Whoever waits for it still hears of the failure.
            asked[name].catch(() => { delete asked[name]; });
        }
        return [name, asked[name]];
    }));
}

const FINE = { night: nightFine, day: dayFine, east: eastFine, north: northFine, water: waterFine, clouds: cloudsFine };
/** The same maps at twice the size, one after the other: [name, Blob]. */
export async function* fineFiles() { for (const [name, url] of Object.entries(FINE)) yield [name, await get(url)]; }
/** They are worth their 2 MB only on a large window, and never on a line that should be spared. */
export const wantsFine = (width) => width * Math.min(2, window.devicePixelRatio || 1) >= 1200 && !navigator.connection?.saveData && !/2g|3g/.test(navigator.connection?.effectiveType ?? "");
