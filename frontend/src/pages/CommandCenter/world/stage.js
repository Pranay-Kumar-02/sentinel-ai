// The stage of the home page: loads the light and the surfaces, builds the lock, the
// cloth, the floor and the globe, and draws them. It has no clock of its own: the page
// calls frame(seconds since the last one). What to show is in `rig`; story.js moves it.

import {
    Color, DataTexture, DirectionalLight, EquirectangularReflectionMapping, Group, LinearFilter, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, PointLight, RGBAFormat, Scene, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { createCloths } from "./cloths";
import { createEarth } from "./earth";
import { sceneFiles } from "./files";
import { createGround, MIRRORED } from "./ground";
import { APART, AXIS, buildLock } from "./layers";
import { brushed, engraving, scale, traces } from "./marks";
import { createMaterials, ICE, standIn } from "./materials";
import { createPost } from "./post";
import { softBoxes } from "./softboxes";

const VIEW = 25, MOST = 1.75e6, CANVAS = 3.4e6, SAMPLES = 40, EARTH = -17, EARTH_SIZE = 2, SKY = 1024;
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const follow = (s, to, stiff, damp, dt) => { s.v += ((to - s.x) * stiff - s.v * damp) * dt; s.x += s.v * dt; if (Math.abs(to - s.x) < 0.0015 && Math.abs(s.v) < 0.004) { s.x = to; s.v = 0; } };
const spring = (x = 0) => ({ x, v: 0 });
/** Evenly spread numbers from 0 to 1. */
const halton = (i, base) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base); } return r; };

/** What the story moves. The values are the opening picture. */
export const START = {
    yaw: 0.46, pitch: 0.20, far: 8.2, x: 0, y: 0.06, z: 0, sx: 0.42, sy: 0, roll: 0,
    apart: 0, lift: 0, cloth: 1, floor: 1, wet: 0.35, glow: 1, spin: 0, iris: 0, open: 0, run: 0, aside: 0, lock: 1, split: 0, push: 0,
    earth: 0, rush: 0, bend: 0, dark: 0, room: 1,
};

async function light(blob) {
    const file = await blob;
    const { data, width, height, type } = new HDRLoader().parse(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    softBoxes(data, width, height);
    const t = new DataTexture(data, width, height, RGBAFormat, type, EquirectangularReflectionMapping);
    t.minFilter = t.magFilter = LinearFilter; t.flipY = true; t.needsUpdate = true;
    return t;
}
/** An empty texture that can already be put on a material. fill() gives it, and its copies, the picture. */
function picture(blob, sharp, color) {
    const t = new Texture();
    t.flipY = false; t.anisotropy = sharp;
    if (color) t.colorSpace = SRGBColorSpace;
    const image = blob.then((b) => createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
    image.catch(() => {});
    t.userData.fill = async (...copies) => { t.image = await image; for (const c of [t, ...copies]) c.needsUpdate = true; };
    return t;
}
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
    const files = sceneFiles(), floorC = picture(files.color, sharp, true), floorN = picture(files.normal, sharp), floorR = picture(files.rough, sharp), wear = picture(files.wear, sharp);
    const sky = light(files.studio);
    sky.catch(() => {});
    await document.fonts?.load("600 40px 'Archivo Variable'", "S0").catch(() => {});
    stop();

    // ── Light ──
    const scene = new Scene(), room = studioLight(renderer);
    scene.environment = room.early;
    shaders.push(room.built);
    undo.push(() => room.dispose());
    const key = new DirectionalLight(0xf3f8ff, 2.6), rim = new DirectionalLight(0x7fdcff, 1.5);
    const KEY = new Vector3(-2.98, 4.8, 2.02).multiplyScalar(1.2), RIM = new Vector3(3.4, 1.8, -3.6);
    key.position.copy(KEY);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    Object.assign(key.shadow.camera, { left: -2.3, right: 2.3, top: 2.3, bottom: -2.3, near: 1, far: 13 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 3.2;
    rim.position.copy(RIM);
    const inner = [0, 1].map(() => new PointLight(ICE.clone(), 0.5, 3.2, 1.8));
    scene.add(key, key.target, rim, ...inner);
    for (const l of [key, rim, ...inner]) l.layers.enable(MIRRORED);
    undo.push(() => key.shadow.dispose());
    await breath(); stop();

    // ── Things ──
    const ground = createGround({ color: floorC, normal: floorN, rough: floorR });
    const cloths = createCloths(files.drape, fail);
    const earth = createEarth(), far = new Group();
    far.position.set(0, AXIS - 0.72, EARTH); far.scale.setScalar(EARTH_SIZE); far.add(earth.all);
    const post = createPost(Math.min(4, renderer.capabilities.maxSamples));
    undo.push(() => ground.dispose(), () => cloths.dispose(), () => earth.dispose(), () => post.dispose());
    const camera = new PerspectiveCamera(VIEW, 1, 0.02, 60);
    scene.add(camera);
    // Every shader is built in the background, with the picture it will draw into: those of
    // the surroundings while the lock is made, then the lock's own.
    const build = (...things) => {
        scene.add(...things);
        renderer.setRenderTarget(post.main);
        for (const thing of things) shaders.push(renderer.compileAsync(thing, camera, scene));
        renderer.setRenderTarget(null);
    };
    build(cloths.group, ground.mesh, far);
    for (const [material, to] of post.passes()) shaders.push(prepare(renderer, [material], to));
    await breath(); stop();

    const paths = traces(sharp), run = { value: 0 };
    paths.userData.run = run;
    const name = engraving(sharp), dialMap = scale(sharp), brush = brushed(sharp);
    const materials = createMaterials({ wear, name, dial: dialMap, paths, brush });
    undo.push(() => { materials.dispose(); for (const t of [floorC, floorN, floorR, wear, name.deep, name.paint, name.bare, dialMap, brush, paths]) t.dispose(); });
    const make = buildLock(materials);
    let built;
    for (;;) { const { value, done } = make.next(); if (done) { built = value; break; } await breath(); stop(); }
    const { all: lock, layers, iris, arm } = built;
    lock.traverse((o) => o.layers.enable(MIRRORED));
    undo.push(() => lock.traverse((o) => o.geometry?.dispose()));
    build(lock);
    const [studio] = await Promise.all([sky, cloths.ready, floorC.userData.fill(), floorN.userData.fill(), floorR.userData.fill(), wear.userData.fill(), ...shaders]);
    shaders.length = 0;
    stop();
    scene.environment = room.fill(studio);
    await breath(); stop();

    // ── Movement ──
    const rig = { ...START }, place = { x: 1, y: 0, zoom: 1 };
    let dirty = true, rest = 0, seenAs = "", w = 0, h = 0, detail = 1, slow = 0, quick = 0, wait = 90, done = 0, enough = SAMPLES, looked = false, late = 0, crawl = 0, time = 3, busy = false, moving = true, pointer = null, before = null, shadows = 3, last = "";
    const px = spring(), py = spring(), gust = spring(), glow = spring(0.3), open = spring(), turn = spring(), near = spring(1);
    const spot = new Vector3(), aim = new Vector3(), shift = [0, 0], stood = new Vector3(), side = new Vector3(), over = new Vector3();

    function pose(dt) {
        const hidden = cloths.veil.on && cloths.veil.phase !== "pull" && rig.cloth > 0.5;
        const speed = pointer && before ? Math.min(1, Math.hypot(pointer[0] - before[0], pointer[1] - before[1]) * 14) : 0;
        before = pointer && [...pointer];
        follow(px, pointer ? pointer[0] : 0, 16, 8, dt);
        follow(py, pointer ? pointer[1] : 0, 16, 8, dt);
        follow(gust, Math.max(speed, cloths.veil.phase === "pull" && cloths.veil.on ? 0.9 : 0), 9, 4.5, dt);
        follow(glow, hidden ? 0.3 : 1, 14, 5, dt);
        follow(open, busy ? 1 : 0, 34, 9, dt);
        follow(turn, busy ? 1 : 0, 26, 8, dt);
        follow(near, hidden ? 1 : 0, 3.2, 3.4, dt);

        // The layers leave one after the other, the outer ones first.
        const go = (z) => ease(rig.apart * 1.5 - 0.5 * (1 - Math.min(1, Math.abs(z) / 1.98)));
        // Then what lies in front of the layer in question moves on, as pages do.
        for (const [id, z] of Object.entries(APART)) layers[id].position.z = z * go(z) + rig.push * ease((z - rig.split) / 0.24 + 0.5);
        layers.dial.position.x = rig.aside * 0.9; layers.dial.position.y = rig.aside * 0.55;
        const spun = -1.5708 * turn.x - rig.spin * 2.6;
        const wheel = (g, a) => { g.rotation.z = a; g.position.y = g.userData.y + AXIS - Math.cos(a) * AXIS; g.position.x = g.userData.x + Math.sin(a) * AXIS; };
        layers.dial.userData = { x: layers.dial.position.x, y: layers.dial.position.y };
        wheel(layers.dial, spun);
        [1, -1.35, 0.8].forEach((k, i) => { layers[`disc${i}`].userData = { x: 0, y: 0 }; wheel(layers[`disc${i}`], spun * k + i * 0.7 * (1 - ease(rig.open + open.x))); });
        const up = Math.max(0, rig.open + open.x), swing = -ease((up - 0.35) / 0.65) * 0.62 * Math.min(1, Math.max(0, open.x));
        arm.position.set(0.25 - Math.cos(swing) * 0.25, ease(up / 0.7) * 0.135, Math.sin(swing) * 0.25 + layers.core.position.z);
        arm.rotation.y = swing;
        const eye = 1.11 - 0.81 * ease(rig.iris);
        for (const { m } of iris) m.rotation.z = eye;
        lock.position.y = rig.lift;
        lock.rotation.z = rig.roll;
        lock.visible = rig.lock > 0.01;
        run.value = rig.run;
        const shine = Math.max(0, glow.x) * rig.glow;
        materials.light.color.copy(ICE).multiplyScalar(2.6 * shine);
        inner[0].position.set(0, AXIS * rig.apart - 0.05 + rig.lift, 0.46 + rig.apart * 0.23); inner[1].position.set(0, AXIS + rig.lift, -0.30 + layers.board.position.z * 0.45);
        inner[0].intensity = shine * (0.008 + rig.apart * 0.57) * rig.lock; inner[1].intensity = shine * (0.30 + rig.apart * 0.34) * rig.lock;
        materials.light.visible = shine > 0.01;

        cloths.step(dt, time, gust.x, rig.cloth);
        cloths.group.visible = rig.cloth > 0.01;
        ground.mesh.visible = rig.floor > 0.01;
        ground.share.uFade.value = rig.floor; ground.share.uWet.value = rig.wet;
        far.visible = rig.earth > 0.001;
        if (far.visible) { earth.step(rig.earth, (h * 0.0100 * EARTH_SIZE) / place.zoom / Math.tan((VIEW * Math.PI) / 360)); }

        // The camera is a sum of parts: the story, the pointer, and the first moment.
        const calm = 1 - rig.rush * 0.8, a = rig.yaw + px.x * 0.14 * calm, b = Math.max(-0.02, rig.pitch - py.x * 0.055 * calm), dist = (rig.far + near.x * 0.6 + open.x * 0.35) * (1 + (place.zoom - 1) * (1 - rig.aside));
        aim.set(rig.x, rig.y + near.x * 0.05, rig.z);
        camera.position.set(aim.x + Math.sin(a) * Math.cos(b) * dist, aim.y + Math.sin(b) * dist, aim.z + Math.cos(a) * Math.cos(b) * dist);
        camera.lookAt(aim);
        const sx = rig.sx * place.x, sy = rig.sy + place.y;
        shift[0] = (-sx * w) / 2; shift[1] = (sy * h) / 2;
        camera.setViewOffset(w, h, shift[0], shift[1], w, h);
        camera.updateMatrixWorld();
        spot.copy(aim).project(camera);
        const { look } = post;
        look.uSpot.value.set(sx * 0.5 + 0.5, sy * 0.5 + 0.5);
        look.uTime.value = time; look.uRush.value = rig.rush; look.uBend.value = rig.bend; look.uDark.value = rig.dark; look.uRoom.value = rig.room * (0.55 + 0.45 * Math.min(1, glow.x));

        const now = [rig.apart, rig.split, rig.push, rig.lift, rig.roll, rig.aside, rig.lock > 0.01, up, spun, eye].map((x) => Number(x).toFixed(4)).join();
        if (now !== last || cloths.veil.on || cloths.veil.moved) { shadows = 2; last = now; cloths.veil.moved = false; }
    }
    function draw() {
        if (failed || gone || !w) return;
        if (shadows > 0 && rig.lock > 0.01) { renderer.shadowMap.needsUpdate = true; shadows--; }
        if (ground.mesh.visible && rig.wet > 0.02 && rig.lock > 0.01) { ground.mesh.visible = false; ground.mirror(renderer, scene, camera); ground.mesh.visible = true; }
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
        const jx = halton(n + 1, 2) - 0.5, jy = halton(n + 1, 3) - 0.5, ratio = post.look.uSize.value.x / w, lens = 0.004 * camera.position.distanceTo(aim);
        stood.copy(camera.position);
        side.setFromMatrixColumn(camera.matrixWorld, 0); over.setFromMatrixColumn(camera.matrixWorld, 1);
        camera.position.addScaledVector(side, Math.cos(turn1) * r * lens).addScaledVector(over, Math.sin(turn1) * r * lens);
        camera.lookAt(aim);
        camera.setViewOffset(w, h, shift[0] + jx / ratio, shift[1] + jy / ratio, w, h);
        camera.updateMatrixWorld();
        // The lamps are areas: the key a soft box of about a metre, the rim a narrow strip.
        const a = turn1 * 1.7 + 1, q = Math.sqrt(((n * 7) % SAMPLES + 0.5) / SAMPLES);
        key.position.set(KEY.x + Math.cos(a) * q * 0.62, KEY.y + Math.sin(a) * q * 0.30, KEY.z + Math.sin(a) * q * 0.62);
        rim.position.set(RIM.x + Math.cos(a) * q * 0.4, RIM.y + (halton(n + 1, 5) - 0.5) * 3, RIM.z);
        if (rig.lock > 0.01) renderer.shadowMap.needsUpdate = true;
        const to = post.sample();
        renderer.setRenderTarget(to); renderer.clear(); renderer.render(scene, camera);
        post.collect(renderer, to, n);
        post.render(renderer, true);
        done += 1;
        key.position.copy(KEY); rim.position.copy(RIM);
        camera.position.copy(stood); camera.lookAt(aim); camera.setViewOffset(w, h, shift[0], shift[1], w, h); camera.updateMatrixWorld();
        shadows = 2;
    }
    function fit() {
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2, Math.max(1, Math.sqrt(CANVAS / (w * h)))), cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio));
        const size = renderer.getSize(new Vector2());
        if (size.x !== cw || size.y !== ch) renderer.setSize(cw, ch, false);
        const scale = Math.min(1, Math.sqrt(MOST / (cw * ch))) * detail;
        post.size(cw, ch, scale); ground.size(cw, ch);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        done = 0; dirty = true;
    }

    return {
        rig, camera, earth, scene, renderer, layers, key, rim,
        size(width, height) { if (!width || !height || (width === w && height === h)) return; w = width; h = height; fit(); },
        /** Where the object goes on this screen: how far aside, how high, how small. */
        put(p) { Object.assign(place, p); far.scale.setScalar(EARTH_SIZE / place.zoom); },
        aim(at) { pointer = at; },
        busy(on) { busy = on; },
        touch() { dirty = true; },
        throwOver: () => cloths.throwOver(),
        hidden: () => cloths.veil.on,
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
            const state = [...Object.values(rig), px.x, py.x, gust.x, glow.x, open.x, turn.x, near.x, ...earth.globe.quaternion].map((x) => Math.round(x * 20000)).join() + cloths.veil.on + w + h + detail;
            if (state === seenAs) rest += 1; else { rest = 0; seenAs = state; }
            moving = rest <= 3 || dirty;
            if (!moving) { if (watch && done < enough) { refine(); looked = true; } return; }
            dirty = false; time += dt; done = 0;
            draw();
        },
        /** Draws every kind of picture once, unseen, so nothing has to be sent to the graphics chip in the middle of a scroll. */
        warm() {
            const now = { ...rig };
            for (const set of [{ earth: 1, lock: 1, floor: 1 }, { rush: 0.5, bend: 0.2, apart: 1, wet: 1 }]) { Object.assign(rig, now, set); pose(0.0001); draw(); }
            Object.assign(rig, now); time = 3; dirty = true;
        },
        /** For one still picture: everything at rest, the cover gone. */
        still(set = {}) { Object.assign(rig, set); cloths.veil.on = false; glow.x = 1; near.x = 0; for (let i = 0; i < 2; i++) { pose(0.0001); draw(); } done = 0; },
        /** The still at its best, at once. For art/world.html. */
        polish(n = SAMPLES) { for (done = 0; done < n;) refine(); },
        detail: () => detail,
        dispose,
        ink: Color,
    };
}
