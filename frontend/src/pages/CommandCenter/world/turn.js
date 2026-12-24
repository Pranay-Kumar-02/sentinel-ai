// How the Earth stands: always with the sun where it really is right now. The picture needs
// the sun behind, best on the right, so not the sun is moved but the Earth is turned, about the
// one axis that is left free. Of the views that remain, the one with the most lit cities wins.

import { Matrix4, Quaternion, Vector3 } from "three";
import { sunAt } from "../../../utils/watch";

const RAD = Math.PI / 180;
/** From longitude and latitude to a place on the unit globe; 0, 0 faces +z. */
export const onGlobe = (lon, lat, out = new Vector3()) => out.set(Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD));

// City light by longitude, 15 degrees each from 180 west, measured on the night picture.
const LIT = [0.00, 0.01, 0.01, 0.09, 0.21, 0.60, 1.00, 0.26, 0.04, 0.06, 0.01, 0.38, 0.93, 0.49, 0.59, 0.54, 0.43, 0.58, 0.27, 0.77, 0.44, 0.13, 0.00, 0.00];
/** How high the sun stands over the picture, in degrees. */
export const HEIGHT = 6;
const WANTED = new Vector3(0, Math.cos(12 * RAD), Math.sin(12 * RAD));

/** The turn that brings the sun to `to` with north as close to `wanted` as it can be. */
export function turnTo(sun, to, wanted = WANTED) {
    const frame = (a, b) => { const x = a.clone().normalize(), z = x.clone().cross(b).normalize(); return new Matrix4().makeBasis(x, z.clone().cross(x), z); };
    return new Quaternion().setFromRotationMatrix(frame(to, wanted).multiply(frame(sun, new Vector3(0, 1, 0)).transpose()));
}

/** At time `t`: { turn, sun (in the scene), lon and lat that face the reader }. */
export function homeTurn(t) {
    const real = onGlobe(...sunAt(t));
    let best = null;
    // Behind on the right if that shows enough lamps, otherwise behind on the left.
    for (const az of [108, 114, 120, 126, 132, 138, 144, 150, 156, -120, -128, -136, -144, -152]) {
        const sun = onGlobe(az, HEIGHT), turn = turnTo(real, sun), back = turn.clone().invert();
        let score = 0;
        const p = new Vector3();
        for (let i = 0; i < 24; i++) for (const lat of [18, 42]) {
            onGlobe(i * 15 - 172.5, lat, p).applyQuaternion(turn);
            // Seen from the front, on the night side, and not too close to the edge.
            score += LIT[i] * Math.max(0, p.z) ** 0.7 * (p.dot(sun) < -0.05 ? 1 : 0.1);
        }
        score *= (1 - Math.abs(Math.abs(az) - 130) * 0.006) * (az < 0 ? 0.7 : 1);
        if (!best || score > best.score) { const f = new Vector3(0, 0, 1).applyQuaternion(back); best = { score, turn, sun, lat: Math.asin(f.y) / RAD, lon: Math.atan2(f.x, f.z) / RAD }; }
    }
    return best;
}

/** How far the Earth has turned under the stars at time `t`, in degrees. */
export const starTurn = (t) => (280.46062 + 360.98564737 * (t / 86400000 - 10957.5)) % 360;
