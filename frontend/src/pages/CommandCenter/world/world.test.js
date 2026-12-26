// The parts of the scene that must be true or whole, checked without a graphics chip.
import { readFileSync } from "node:fs";
import { PMREMGenerator, Vector3 } from "three";
import { expect, test } from "vitest";
import { sunAt } from "../../../utils/watch";
import { countDays, DAYS } from "./days";
import { studioLight } from "./load";
import { cells, holes, HOLES, shieldShape } from "./shield";
import { ROUND, START, swayAt } from "./stage";
import { pictures } from "./story";
import { readStars } from "./sky";
import { homeTurn, onGlobe, starTurn } from "./turn";

const HOURS = Array.from({ length: 24 }, (_, h) => Date.UTC(2026, 11, 24, h)), YEAR = Array.from({ length: 12 }, (_, m) => Date.UTC(2026, m, 21, 5));

test("at any hour and season the real sun stands behind the Earth, and the turn keeps it over the right place", () => {
    for (const t of [...HOURS, ...YEAR]) {
        const { turn, sun } = homeTurn(t);
        expect(onGlobe(...sunAt(t)).applyQuaternion(turn).distanceTo(sun)).toBeLessThan(1e-4);
        expect(sun.z).toBeLessThan(-0.2);
        // North stays up.
        expect(new Vector3(0, 1, 0).applyQuaternion(turn).y).toBeGreaterThan(0.6);
    }
});

test("only the opening picture sways, and the sway starts and ends at its place without a jump", () => {
    const all = pictures(false);
    expect(Object.keys(all).filter((k) => ({ ...START, ...all[k].set }).sway > 0)).toEqual(["hero"]);
    for (const k of ["yaw", "pitch", "far"]) {
        expect(swayAt(0)[k]).toBeCloseTo(0, 9);
        expect(swayAt(ROUND)[k]).toBeCloseTo(0, 9);
    }
    expect(Math.abs(swayAt(ROUND / 4).yaw)).toBeGreaterThan(0.1);
});

test("the stars turn once in a sidereal day", () => {
    const day = 86164.0905 * 1000, t = HOURS[0], apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    expect(apart(starTurn(t), starTurn(t + day))).toBeLessThan(0.01);
    expect(apart(starTurn(t), starTurn(t + day / 4))).toBeCloseTo(90, 1);
    // Greenwich sidereal time at the start of the year 2000: 18 h 41 min 50.5 s at noon.
    expect(apart(starTurn(Date.UTC(2000, 0, 1, 12)), 280.46)).toBeLessThan(0.05);
});

test("the star file holds the bright stars where the sky has them", () => {
    const raw = readFileSync("src/assets/earth/stars.bin"), stars = readStars(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    expect(stars.length).toBeGreaterThan(6000);
    const sirius = stars.reduce((a, b) => (b.bright < a.bright ? b : a));
    expect([sirius.ra, sirius.dec].map(Math.round)).toEqual([101, -17]);
});

test("the shield is closed: hexagons, twelve pentagons, and no broken number", () => {
    const list = cells(), shape = shieldShape(list), sides = list.map((c) => c.ring?.length ?? c.corners?.length);
    expect(list).toHaveLength(2252);
    expect(sides.filter((n) => n === 5)).toHaveLength(12);
    expect(sides.filter((n) => n === 6)).toHaveLength(2240);
    for (const a of Object.values(shape.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
});

test("the open cells lie apart, so each one can be counted", () => {
    const open = holes(cells(), new Vector3(-0.24, 0.1, 0.96).normalize());
    expect(open).toHaveLength(HOLES);
    open.forEach((a, i) => open.slice(i + 1).forEach((b) => expect(a.angleTo(b)).toBeGreaterThan(0.2)));
});

test("days are counted in local time, today first, and what is older or broken is left out", () => {
    const now = new Date(2026, 11, 24, 0, 30).getTime(), at = (d, h) => new Date(2026, 11, 24 - d, h).toISOString();
    const days = countDays([at(0, 0), at(1, 23), at(1, 1), at(30, 12), at(31, 12), "no date", undefined], now);
    expect(days).toHaveLength(DAYS);
    expect([days[0], days[1], days[2], days[30]]).toEqual([1, 2, 0, 1]);
    expect(days.reduce((a, b) => a + b)).toBe(4);
});

test("this three.js still has the internals that prepare the light in the background", () => {
    // If this fails after an update of three.js, the home page freezes for seconds while it loads. See studioLight in load.js.
    for (const name of ["_setSize", "_allocateTarget"]) expect(PMREMGenerator.prototype[name], name).toBeTypeOf("function");
    expect(studioLight({}).early?.isPMREMTexture).toBe(true);
});
