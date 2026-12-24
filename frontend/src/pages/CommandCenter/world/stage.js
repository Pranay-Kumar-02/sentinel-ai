// The stage of the home page: loads the light and the pictures, builds the Earth, its shield and
// what stands round them, and draws them. It has no clock of its own: the page calls
// frame(seconds since the last one). What to show is in `rig`; story.js moves it.

import {
    DataTexture, DirectionalLight, EquirectangularReflectionMapping, Group, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, MirroredRepeatWrapping, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Raycaster, RedFormat, RepeatWrapping, RGBAFormat, Scene, Sphere, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { createEarth } from "./earth";
import { fineFiles, sceneFiles, wantsFine } from "./files";
import { standIn } from "./materials";
import { createParcel } from "./parcel";
import { createPost } from "./post";
import { createRing } from "./ring";
import { createSatellite } from "./satellite";
import { createShield, HIT, RADIUS } from "./shield";
import { createSky } from "./sky";
import { softBoxes } from "./softboxes";
import { homeTurn, starTurn } from "./turn";

const VIEW = 25, MOST = 1.75e6, CANVAS = 3.4e6, SAMPLES = 40, SKY = 1024;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const follow = (s, to, stiff, damp, dt) => { s.v += ((to - s.x) * stiff - s.v * damp) * dt; s.x += s.v * dt; if (Math.abs(to - s.x) < 0.0015 && Math.abs(s.v) < 0.004) { s.x = to; s.v = 0; } };
const spring = (x = 0) => ({ x, v: 0 });
/** Evenly spread numbers from 0 to 1. */
const halton = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };

/** Where the satellite flies, and the direction in which the open cells lie. */
export const ORBIT = new Vector3(0.10, 0.62, 1.42), WEAK = new Vector3(-0.24, 0.10, 0.96).normalize();
const SAT = 0.062, DOWN = new Vector3(-0.16, 0.46, 0.87).normalize(), FOOT = 0.17;

/** What the story moves. The values are the opening picture. */
export const START = {
    yaw: 0, pitch: 0.02, far: 4.55, x: 0, y: 0, z: 0, sx: 0.44, sy: 0, ux: 0, uy: 1, uz: 0,
    shell: 1, open: 0, burst: 0, hold: 1, parcel: 1, scan: 0, sat: 0, look: 0, sweep: 0, bad: 0, fixed: 0, ring: 0, days: 0,
    turn: 0, marks: 0, stars: 1, sun: 0, key: 1, rush: 0, bend: 0, dark: 0, room: 0.4, day: 1,
};

async function light(blob) {
    const file = await blob;
    const { data, width, height, type } = new HDRLoader().parse(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    softBoxes(data, width, height);
    const t = new DataTexture(data, width, height, RGBAFormat, type, EquirectangularReflectionMapping);
    t.minFilter = t.magFilter = LinearFilter; t.flipY = true; t.needsUpdate = true;
    return t;
}
/** An empty texture that can already be put on a material. fill() gives it the picture. */
function picture(blob, sharp, { color = false, grey = false, wrap = RepeatWrapping } = {}) {
    const t = new Texture();
    t.flipY = false; t.anisotropy = sharp; t.wrapS = wrap; t.minFilter = LinearMipmapLinearFilter;
    // A grey picture needs one channel, a quarter of the memory.
    if (color) t.colorSpace = SRGBColorSpace;
    if (grey) t.format = RedFormat;
    const image = blob.then((b) => createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
    image.catch(() => {});
    t.userData.fill = async () => { t.image = await image; t.needsUpdate = true; };
    return t;
}
const kind = (name) => (name === "day" ? { color: true } : { grey: true });
const breath = () => new Promise((r) => { setTimeout(r); });
const flat = new PerspectiveCamera();

/**
 * Turns the studio picture into light for every roughness. Building that shader takes about a
 * second, so it is begun at once and in the background; the picture is filled in when it arrives.
 */
function studioLight(renderer) {
    const pmrem = new PMREMGenerator(renderer);
    let target = null, built;
    // These are internals of three.js 0.185. Without them the light still works, only later.
    if (pmrem._setSize && pmrem._allocateTargets) {
        pmrem._setSize(SKY / 4);
        target = pmrem._allocateTargets();
        if (pmrem._ggxMaterial) built = prepare(renderer, [pmrem._ggxMaterial], target);
    }
    return {
        early: target?.texture ?? null, built,
        fill(sky) { target = pmrem.fromEquirectangular(sky, target); sky.dispose(); pmrem.dispose(); return target.texture; },
        dispose() { target?.dispose(); pmrem.dispose(); },
    };
}
/** Builds shaders beside the page, for the target they will draw into. */
function prepare(renderer, materials, target, scene = null) {
    const box = new Group();
    box.add(...materials.map((m) => new Mesh(standIn("position"), m)));
    renderer.setRenderTarget(target);
    const done = renderer.compileAsync(box, flat, scene);
    renderer.setRenderTarget(null);
    return done;
}

export async function createWorld(canvas, { signal, onFail = () => {} } = {}) {
    let gone = false, failed = false;
    // Without a graphics chip the browser may draw with the processor, far too slowly for this.
    // It then gives no context here, and the page shows its still pictures.
    const renderer = new WebGLRenderer({ canvas, failIfMajorPerformanceCaveat: true, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" });
    const undo = [() => renderer.dispose()], shaders = [];
    const fail = (why) => { if (failed || gone) return; failed = true; onFail(why); };
    const clear = () => { undo.reverse().forEach((f) => f()); renderer.forceContextLoss(); };
    // three.js asks every shader in the making whether it is ready, so none may go before that.
    const dispose = () => { if (gone) return; gone = true; if (shaders.length) Promise.allSettled(shaders).then(clear); else clear(); };
    signal?.addEventListener("abort", dispose, { once: true });
    const stop = () => { if (gone) throw new DOMException("Closed", "AbortError"); };
    canvas.addEventListener("webglcontextlost", () => fail("The graphics context was lost."));
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x000000, 0);

    const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    // While the files travel, everything that does not need them is made.
    const files = sceneFiles(), maps = Object.fromEntries(["day", "night", "clouds", "east", "north", "water"].map((n) => [n, picture(files[n], sharp, kind(n))])), wear = picture(files.wear, sharp, { wrap: MirroredRepeatWrapping });
    wear.wrapT = MirroredRepeatWrapping;
    const lamp = light(files.studio), starBytes = files.stars.then((b) => b.arrayBuffer());
    lamp.catch(() => {}); starBytes.catch(() => {});
    await document.fonts?.load("600 40px 'Archivo Variable'", "24").catch(() => {});
    stop();

    // ── Light ──
    const scene = new Scene(), room = studioLight(renderer);
    scene.environment = room.early;
    shaders.push(room.built);
    undo.push(() => room.dispose());
    const key = new DirectionalLight(0xfff4e6, 3.2), fill = new DirectionalLight(0x8fdcff, 0.55), KEY = new Vector3();
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.radius = 3; key.shadow.bias = -0.0006;
    scene.add(key, key.target, fill, fill.target);
    undo.push(() => key.shadow.dispose());
    await breath(); stop();

    // ── Things ──
    const earth = createEarth(maps), post = createPost(Math.min(4, renderer.capabilities.maxSamples));
    undo.push(() => earth.dispose(), () => wear.dispose(), () => post.dispose());
    const camera = new PerspectiveCamera(VIEW, 1, 0.02, 120);
    scene.add(camera);
    // Every shader is built in the background, with the picture it will draw into.
    const build = (...things) => {
        scene.add(...things);
        renderer.setRenderTarget(post.main);
        for (const thing of things) shaders.push(renderer.compileAsync(thing, camera, scene));
        renderer.setRenderTarget(null);
    };
    build(earth.all);
    for (const [material, to] of post.passes()) shaders.push(prepare(renderer, [material], to));
    await breath(); stop();
    const parcel = createParcel(wear); undo.push(() => parcel.dispose()); build(parcel.all);
    await breath(); stop();
    const shield = createShield(WEAK); undo.push(() => shield.dispose()); build(shield.mesh);
    await breath(); stop();
    const sat = createSatellite(wear, sharp); undo.push(() => sat.dispose()); build(sat.all, sat.cone);
    await breath(); stop();
    const ring = createRing(wear, sharp, renderer.capabilities.maxTextureSize); undo.push(() => ring.dispose()); build(ring.all);
    await breath(); stop();
    const sky = createSky(await starBytes); undo.push(() => sky.dispose());
    stop();
    // The stars stand still and the Earth turns under them, so they hang on its frame of this moment.
    const heaven = new Group(); heaven.add(sky.stars);
    build(heaven, sky.sun);

    // The Earth as it stands right now, with the sun behind it on the right.
    const home = homeTurn(Date.now()), away = home.turn.clone(), S = home.sun;
    heaven.quaternion.copy(home.turn);
    sky.stars.rotation.y = MathUtils.degToRad(-starTurn(Date.now()));
    sky.sun.position.copy(S).multiplyScalar(46);
    sat.all.position.copy(ORBIT); sat.all.scale.setScalar(SAT);
    sat.all.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), DOWN.clone().sub(ORBIT).normalize()).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.5));
    // The cone runs from the lens to the ground it looks at.
    const eye = new Vector3(0, -1.45, 0).multiplyScalar(SAT).applyQuaternion(sat.all.quaternion).add(ORBIT), reach = eye.distanceTo(DOWN);
    sat.cone.position.copy(eye); sat.cone.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), DOWN.clone().sub(eye).normalize()); sat.cone.scale.set(FOOT * 0.97, reach * 1.03, FOOT * 0.97);
    ring.all.rotation.order = "ZXY";

    const [studio] = await Promise.all([lamp, ...[...Object.values(maps), wear].map((t) => t.userData.fill()), ...shaders]);
    shaders.length = 0;
    stop();
    scene.environment = room.fill(studio);
    await breath(); stop();

    // ── Movement ──
    const rig = { ...START }, place = { x: 1, y: 0, zoom: 1 };
    let dirty = true, rest = 0, seenAs = "", w = 0, h = 0, detail = 1, slow = 0, quick = 0, wait = 90, done = 0, enough = SAMPLES, looked = false, late = 0, crawl = 0, time = 3, busy = false, moving = true, pointer = null, shadows = 3, last = "", holes = 0;
    // The arrival: the shield closes, then something comes and is stopped.
    let act = 0, beat = 0;
    const COME = 1.35, STRIKE = 1.95, px = spring(), py = spring(), glow = spring(0), touch = spring(), jolt = spring();
    const spot = new Vector3(), aim = new Vector3(), shift = [0, 0], stood = new Vector3(), side = new Vector3(), over = new Vector3(), ray = new Raycaster(), ball = new Sphere(new Vector3(), RADIUS), point = new Vector3(), on = new Vector3(0, 0, 1), subject = new Vector3(), flatS = new Vector3();

    /** The place on the shield under a place on the screen, or null. */
    function under(at) {
        ray.setFromCamera(new Vector2(at[0], -at[1]), camera);
        return ray.ray.intersectSphere(ball, point) ? point.normalize() : null;
    }

    function pose(dt) {
        act += dt;
        follow(px, pointer ? pointer[0] : 0, 16, 8, dt);
        follow(py, pointer ? pointer[1] : 0, 16, 8, dt);
        const found = pointer && rig.shell > 0.5 && rig.burst < 0.01 ? under(pointer) : null;
        if (found) on.lerp(found, touch.x < 0.05 ? 1 : Math.min(1, dt * 14)).normalize();
        follow(touch, found ? 1 : 0, 30, 10, dt);
        // While something is typed, the shield answers with one wave after another.
        if (busy) { beat -= dt; if (beat <= 0) { shield.wave(HIT); beat = 0.62; } } else beat = 0;
        follow(jolt, 0, 120, 9, dt);
        const landed = act - STRIKE;
        if (landed >= 0 && landed - dt < 0 && act > dt) { shield.wave(HIT); jolt.v = 1; }
        follow(glow, landed > 0 ? 1 : 0, 22, 9, dt);
        shield.step(dt);

        const u = shield.share, hold = Math.max(0, glow.x) * rig.hold;
        shield.mesh.visible = rig.shell > 0.004 && rig.burst < 0.995;
        u.uSee.value = rig.shell; u.uHold.value = hold; u.uOpen.value = rig.open; u.uBurst.value = rig.burst; u.uBuild.value = Math.min(1, act / COME); u.uRed.value = rig.bad;
        u.uPoint.value.set(on.x, on.y, on.z, Math.max(0, touch.x) * 0.62 * (1 - Math.min(1, rig.bad)));
        shield.holes(rig.bad > 0.001 ? holes : 0, rig.fixed);

        const flying = Math.max(0, 1 - Math.max(0, act - (STRIKE - 0.5)) / 0.5);
        parcel.step({ away: act >= STRIKE ? Math.max(0, jolt.x) * 0.06 : 0.001 + 3.2 * flying, trail: (act >= STRIKE ? rig.hold : act > STRIKE - 0.5 ? 1 : 0) * (1 - ease(rig.scan * 3)), fire: hold * (1 - ease(rig.scan * 4)) * (1 + Math.max(0, jolt.x) * 6), heat: 1 - ease(rig.scan * 2) * 0.9, scan: rig.scan, see: act > STRIKE - 0.5 ? rig.parcel : 0 });

        // The globe stands as it does now, or turned to the report in question.
        earth.globe.quaternion.slerpQuaternions(home.turn, away, ease(rig.turn));
        heaven.quaternion.copy(earth.globe.quaternion);
        earth.step(rig.marks);
        const e = earth.share;
        e.uTouch.value.set(HIT.x, HIT.y, HIT.z, hold * rig.shell); e.uLook.value.set(DOWN.x, DOWN.y, DOWN.z, rig.look); e.uWide.value = FOOT; e.uSweep.value = rig.sweep; e.uDay1.value = rig.day;
        sat.all.visible = rig.sat > 0.01; sat.cone.visible = rig.look > 0.004; sat.cone.material.uniforms.uSee.value = rig.look;
        ring.all.visible = rig.ring > 0.002; const grow = 1 + (1 - ease(rig.ring)) * 0.9; ring.all.scale.setScalar(grow);
        ring.all.rotation.set(0.10, rig.days * ring.step, -0.13);
        sky.share.uPower.value = rig.sun; sky.sun.visible = rig.sun > 0.004; sky.share.uSee.value = rig.stars; sky.stars.visible = rig.stars > 0.004;

        // The camera is a sum of parts: the story, the pointer, and the first moment.
        const calm = 1 - rig.rush * 0.8, first = 1 - ease(act / 2.6), a = rig.yaw + px.x * 0.10 * calm + first * 0.16, b = rig.pitch - py.x * 0.05 * calm, dist = (rig.far + first * 0.9) * place.zoom;
        aim.set(rig.x, rig.y, rig.z);
        camera.position.set(aim.x + Math.sin(a) * Math.cos(b) * dist, aim.y + Math.sin(b) * dist, aim.z + Math.cos(a) * Math.cos(b) * dist);
        camera.up.set(rig.ux, rig.uy, rig.uz).normalize(); camera.lookAt(aim);
        // The studio goes with the camera, only a little slower, so metal keeps its clean shapes.
        scene.environmentRotation.y = a * 0.88;
        const sx = rig.sx * place.x, sy = rig.sy + place.y;
        shift[0] = (-sx * w) / 2; shift[1] = (sy * h) / 2;
        camera.setViewOffset(w, h, shift[0], shift[1], w, h);
        camera.updateMatrixWorld();
        spot.copy(aim).project(camera);
        // Sunlight for what is close by, and its shadow box round that thing.
        subject.copy(rig.sat > 0.01 ? ORBIT : parcel.group.position); KEY.copy(S).multiplyScalar(2);
        const wide = rig.sat > 0.01 ? 0.36 : 0.075, cam = key.shadow.camera;
        if (cam.right !== wide) { Object.assign(cam, { left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: 3 }); cam.updateProjectionMatrix(); key.shadow.normalBias = wide * 0.004; }
        key.intensity = 3.2 * rig.key;
        key.position.copy(subject).add(KEY); key.target.position.copy(subject);
        fill.position.copy(camera.position).addScaledVector(side.setFromMatrixColumn(camera.matrixWorld, 0), -2).add(over.set(0, 2, 0)); fill.target.position.copy(aim);
        const { look } = post;
        look.uSpot.value.set(sx * 0.5 + 0.5, sy * 0.5 + 0.5);
        look.uTime.value = time; look.uRush.value = rig.rush; look.uBend.value = rig.bend; look.uDark.value = rig.dark; look.uRoom.value = rig.room;
        sky.share.uSize.value = Math.max(1, look.uSize.value.y / 900) * (post.main.height / Math.max(1, look.uSize.value.y));

        const now = [subject.x, subject.y, subject.z, wide, rig.scan].map((x) => Number(x).toFixed(4)).join();
        if (now !== last) { shadows = 2; last = now; }
    }
    const shaded = () => rig.sat > 0.01 || rig.parcel > 0.01;
    function draw() {
        if (failed || gone || !w) return;
        if (shadows > 0 && shaded()) { renderer.shadowMap.needsUpdate = true; shadows--; }
        renderer.setRenderTarget(post.main);
        renderer.clear();
        renderer.render(scene, camera);
        post.render(renderer);
    }
    /**
     * One more sample of the still picture. While nothing moves, many pictures are averaged, each
     * from a slightly other place in the pixel, in the lens and in the lamps. That gives clean
     * edges, soft shadows and a little depth of field, on slow machines too.
     */
    function refine() {
        const n = done, turn1 = n * 2.399963, r = Math.sqrt((n + 0.5) / SAMPLES);
        const jx = halton(n + 1, 2) - 0.5, jy = halton(n + 1, 3) - 0.5, ratio = post.look.uSize.value.x / w, lens = 0.0016 * camera.position.distanceTo(aim);
        stood.copy(camera.position);
        side.setFromMatrixColumn(camera.matrixWorld, 0); over.setFromMatrixColumn(camera.matrixWorld, 1);
        camera.position.addScaledVector(side, Math.cos(turn1) * r * lens).addScaledVector(over, Math.sin(turn1) * r * lens);
        camera.lookAt(aim);
        camera.setViewOffset(w, h, shift[0] + jx / ratio, shift[1] + jy / ratio, w, h);
        camera.updateMatrixWorld();
        const a = turn1 * 1.7 + 1, q = Math.sqrt(((n * 7) % SAMPLES + 0.5) / SAMPLES) * 0.05;
        flatS.copy(key.position); key.position.addScaledVector(side, Math.cos(a) * q).addScaledVector(over, Math.sin(a) * q);
        if (shaded()) renderer.shadowMap.needsUpdate = true;
        const to = post.sample();
        renderer.setRenderTarget(to); renderer.clear(); renderer.render(scene, camera);
        post.collect(renderer, to, n);
        post.render(renderer, true);
        done += 1;
        key.position.copy(flatS);
        camera.position.copy(stood); camera.lookAt(aim); camera.setViewOffset(w, h, shift[0], shift[1], w, h); camera.updateMatrixWorld();
        shadows = 2;
    }
    function fit() {
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2, Math.max(1, Math.sqrt(CANVAS / (w * h)))), cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio));
        const size = renderer.getSize(new Vector2());
        if (size.x !== cw || size.y !== ch) renderer.setSize(cw, ch, false);
        const scale = Math.min(1, Math.sqrt(MOST / (cw * ch))) * detail;
        post.size(cw, ch, scale);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        done = 0; dirty = true;
    }

    return {
        rig, camera, earth, scene, renderer, home,
        size(width, height) { if (!width || !height || (width === w && height === h)) return; w = width; h = height; fit(); },
        /** Where the object goes on this screen: how far aside, how high, how small. */
        put(p) { Object.assign(place, p); },
        aim(at) { pointer = at; },
        busy(on) { busy = on; },
        touch() { dirty = true; },
        /** A tap on the shield sends a wave from there. Says whether there was a shield. */
        tap(at) { const p = rig.shell > 0.5 && rig.burst < 0.01 && under(at); if (p) shield.wave(p); return Boolean(p); },
        /** Which place the globe turns to in the part about the reports. Without one it stands as it does now. */
        face(lon, lat, k = 1, from = away.clone()) { away.slerpQuaternions(from, lon === null ? home.turn : earth.facing(lon, lat), k); dirty = true; },
        facing: () => away.clone(),
        /** How many cells of the shield stand open. */
        holes(n) { holes = Math.max(0, Math.min(7, n)); dirty = true; },
        days(counts) { ring.days(counts); dirty = true; },
        /** Finer pictures of the Earth, one at a time, when nothing moves. */
        async finer() {
            if (!wantsFine(w)) return;
            for await (const [name, blob] of fineFiles()) {
                const t = picture(Promise.resolve(blob), sharp, kind(name));
                await t.userData.fill();
                while (!gone && (moving || document.hidden)) await new Promise((r) => { setTimeout(r, 120); });
                if (gone) { t.dispose(); return; }
                renderer.initTexture(t); earth.finer(name, t); dirty = true;
                await new Promise((r) => { setTimeout(r, 60); });
            }
        },
        /** One step. Slow machines get fewer pixels, not fewer frames. */
        frame(seconds, watch = true) {
            if (failed || gone || !w) return;
            const ms = seconds * 1000;
            // One long pause is a busy moment, several in a row are the machine. Not so from about a
            // second: that is the browser, which slows down a window that is covered by another.
            const paused = ms >= 900;
            crawl = watch && ms >= 200 && !paused ? crawl + 1 : 0;
            if (crawl > 4) { fail("Too slow to be smooth."); return; }
            if (looked) {
                // The time a sample of the still took. A machine that is slow each time makes do with fewer.
                late = ms > 120 && !paused ? late + 1 : 0;
                if (late > 1) enough = Math.min(enough, ms > 400 ? 2 : 10);
            } else if (watch && moving) {
                slow = ms > 21 && ms < 200 ? slow + (ms > 48 ? 3 : 1) : Math.max(0, slow - 0.25);
                quick = ms < 19 ? quick + 1 : 0;
                if (slow > 16 && detail > 0.5) { detail = Math.max(0.5, detail * 0.85); slow = 0; quick = 0; wait = Math.min(1200, wait * 2); fit(); }
                // What was slow for a moment gets its pixels back, each time after a longer wait.
                else if (quick > wait && detail < 1) { detail = Math.min(1, detail / 0.85); quick = 0; fit(); }
                if (slow > 90 && ms > 48) { fail("Too slow to be smooth."); return; }
            }
            looked = false;
            const dt = Math.min(seconds, 0.05);
            pose(dt / 2); pose(dt / 2);
            // Nothing is drawn while nothing changes, so a page that is only read costs nothing.
            const state = [...Object.values(rig), px.x, py.x, glow.x, touch.x, jolt.x, ...(touch.x > 0.001 ? on : []), ...earth.globe.quaternion].map((x) => Math.round(x * 20000)).join() + (act < 3.2 || shield.busy() || busy) + w + h + detail;
            if (state === seenAs && act >= 3.2 && !shield.busy()) rest += 1; else { rest = 0; seenAs = state; }
            moving = rest <= 3 || dirty;
            if (!moving) { if (watch && done < enough) { refine(); looked = true; } return; }
            dirty = false; time += dt; done = 0;
            draw();
        },
        /** Draws every kind of picture once, unseen, so nothing has to be sent to the graphics chip in the middle of a scroll. */
        warm() {
            const now = { ...rig };
            act = 9;
            for (const set of [{ marks: 1, sat: 1, look: 1, bad: 1, sun: 1 }, { ring: 1, scan: 0.5, open: 1, far: 3 }, { rush: 0.5, bend: 0.2, burst: 0.4 }]) { Object.assign(rig, now, set); pose(0.0001); draw(); }
            Object.assign(rig, now); time = 3; act = 0; shadows = 3; dirty = true;
        },
        /** For one still picture: everything at rest. */
        still(set = {}) { Object.assign(rig, set); act = 9; glow.x = 1; glow.v = jolt.x = jolt.v = touch.x = px.x = py.x = 0; for (let i = 0; i < 2; i++) { pose(0.0001); draw(); } done = 0; },
        /** The still at its best, at once. For art/world.html. */
        polish(n = SAMPLES) { for (done = 0; done < n;) refine(); },
        detail: () => detail,
        dispose,
    };
}
