// The hall: the Earth as it stands right now, floating over a steel ring, with every live attack
// drawn as a ray. It has no clock of its own: the page calls frame(seconds since the last one).

import { Group, MathUtils, MirroredRepeatWrapping, PerspectiveCamera, Quaternion, Raycaster, Scene, Sphere, Vector2, Vector3, WebGLRenderer, Euler, DirectionalLight } from "three";
import lineFile from "../../../assets/earth/lines.bin?url";
import { createEarth } from "../../CommandCenter/world/earth";
import { fineFiles, sceneFiles, wantsFine } from "../../CommandCenter/world/files";
import { breath, kind, light, picture, prepare, release, studioLight } from "../../CommandCenter/world/load";
import { createPost } from "../../CommandCenter/world/post";
import { createSky } from "../../CommandCenter/world/sky";
import { onGlobe, starTurn } from "../../CommandCenter/world/turn";
import { sunAt } from "../../../utils/watch";
import { createDais } from "./dais";
import { createGround } from "./ground";
import { createRays } from "./rays";

const VIEW = 25, MOST = 1.75e6, CANVAS = 3.4e6, RAD = Math.PI / 180;
const MAPS = ["day", "night", "clouds", "east", "north", "water"];
/** Degrees a second. The slow turn brings every country past, so no ray stays hidden behind the Earth. */
const SPIN = 2.6, ZOOM = [0.62, 1.2];
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const wrap = (d) => ((d + 540) % 360) - 180;

export async function createHall(canvas, { signal, still = false, onFail = () => {} } = {}) {
    let gone = false, failed = false;
    const renderer = new WebGLRenderer({ canvas, failIfMajorPerformanceCaveat: true, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" });
    const undo = [() => renderer.dispose()], shaders = [], scene = new Scene();
    const fail = (why) => { if (failed || gone) return; failed = true; onFail(why); };
    const clear = () => { release(renderer, scene); undo.reverse().forEach((f) => f()); renderer.forceContextLoss(); };
    // three.js asks every shader in the making whether it is ready, so none may go before that.
    const dispose = () => { if (gone) return; gone = true; if (shaders.length) Promise.allSettled(shaders).then(clear); else clear(); };
    signal?.addEventListener("abort", dispose, { once: true });
    const stop = () => { if (gone) throw new DOMException("Closed", "AbortError"); };
    canvas.addEventListener("webglcontextlost", () => fail("The graphics context was lost."));
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);

    const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const files = sceneFiles(["studio", "wear", "stars", ...MAPS]), maps = Object.fromEntries(MAPS.map((n) => [n, picture(files[n], sharp, kind(n))])), wear = picture(files.wear, sharp, { wrap: MirroredRepeatWrapping });
    wear.wrapT = MirroredRepeatWrapping;
    const lamp = light(files.studio), stars = files.stars.then((b) => b.arrayBuffer()), lines = fetch(lineFile).then((r) => { if (!r.ok) throw new Error(`lines: ${r.status}`); return r.arrayBuffer(); });
    for (const p of [lamp, stars, lines]) p.catch(() => {});
    await document.fonts?.load("600 40px 'Archivo Variable'", "24").catch(() => {});
    stop();

    const room = studioLight(renderer);
    scene.environment = room.early; scene.environmentIntensity = 0.4;
    shaders.push(room.built);
    undo.push(() => room.dispose());
    const key = new DirectionalLight(0xfff4e6, 0.9);
    scene.add(key);
    const earth = createEarth(maps), post = createPost(Math.min(4, renderer.capabilities.maxSamples)), rays = createRays();
    undo.push(() => earth.dispose(), () => wear.dispose(), () => post.dispose(), () => rays.dispose());
    const camera = new PerspectiveCamera(VIEW, 1, 0.05, 120);
    const build = (...things) => {
        renderer.setRenderTarget(post.main);
        for (const thing of things) shaders.push(renderer.compileAsync(thing, camera, scene));
        renderer.setRenderTarget(null);
    };
    scene.add(earth.all); build(earth.all);
    for (const [material, to] of post.passes()) shaders.push(prepare(renderer, [material], to));
    await breath(); stop();
    earth.globe.add(rays.all); build(rays.all);
    const dais = createDais(wear, sharp, renderer.capabilities.maxTextureSize); undo.push(() => dais.dispose()); scene.add(dais.all); build(dais.all);
    await breath(); stop();
    const [starBytes, lineBytes] = await Promise.all([stars, lines]);
    stop();
    const ground = createGround(lineBytes, earth); undo.push(() => ground.dispose()); earth.globe.add(ground.all); build(ground.all);
    // The stars stand still and the Earth turns under them, so they hang on its frame of this moment.
    const sky = createSky(starBytes), heaven = new Group(); undo.push(() => sky.dispose());
    heaven.add(sky.stars, sky.sun); scene.add(heaven); build(heaven);
    const [studio] = await Promise.all([lamp, ...[...Object.values(maps), wear].map((t) => t.userData.fill()), ...shaders]);
    shaders.length = 0;
    stop();
    scene.environment = room.fill(studio);
    await breath(); stop();

    // ── What is shown ──
    const view = { lon: 12, lat: 24, zoom: 1, far: 6.6, pitch: 0.17, aim: -0.15, sx: 0, see: still ? 1 : 0, grow: still ? 1 : 0 };
    const speed = { lon: 0, lat: 0 }, up = new Vector3(), v = new Vector3(), real = new Vector3(), q = new Quaternion(), angles = new Euler(), ray = new Raycaster(), ball = new Sphere(new Vector3(), 1), point = new Vector3();
    let w = 0, h = 0, detail = 1, slow = 0, quick = 0, wait = 90, crawl = 0, dirty = true, held = false, spin = !still, turning = 1, time = 1, minute = 0;

    function pose(dt) {
        time += dt;
        if (!held) {
            // After a throw the globe runs out, then takes up its own slow turn again.
            view.lon = wrap(view.lon + speed.lon * dt); view.lat = Math.max(-68, Math.min(68, view.lat + speed.lat * dt));
            const drag = Math.exp(-dt * 3.2); speed.lon *= drag; speed.lat *= drag;
            turning += ((spin ? 1 : 0) - turning) * Math.min(1, dt * 1.6);
            // Eastward, as the Earth turns.
            view.lon = wrap(view.lon - SPIN * turning * dt * ease(view.see));
        }
        earth.globe.quaternion.setFromEuler(angles.set(view.lat * RAD, -view.lon * RAD, 0, "XYZ"));
        earth.step(0);
        const e = earth.share;
        // By day the ground is dimmed: the rays must stay readable over deserts and clouds.
        e.uDay1.value = 0.30; e.uLamps.value = 1.15;
        heaven.quaternion.copy(earth.globe.quaternion);
        if (time > minute) { minute = time + 60; const now = Date.now(); sky.stars.rotation.y = MathUtils.degToRad(-starTurn(now)); onGlobe(...sunAt(now), real); sky.sun.position.copy(real).multiplyScalar(46); }
        sky.share.uSee.value = 0.55 * view.see; sky.share.uPower.value = 0.32 * view.see;
        rays.share.uTime.value = time; ground.share.uTime.value = time;
        ground.share.uSee.value = view.see; dais.share.uGrow.value = view.grow; dais.share.uSee.value = 0.25 + 0.75 * view.see;
        key.position.copy(e.uSun.value).multiplyScalar(4);

        const near = 1 - ease((view.zoom - 0.62) / 0.38), dist = view.far * view.zoom * (1 + (1 - ease(view.see)) * 0.16), aim = view.aim * (1 - near), pitch = view.pitch * (1 - near * 0.75);
        camera.position.set(0, aim + Math.sin(pitch) * dist, Math.cos(pitch) * dist);
        camera.lookAt(0, aim, 0);
        camera.setViewOffset(w, h, (-view.sx * w) / 2, 0, w, h);
        camera.updateMatrixWorld();
        const { look } = post;
        look.uSpot.value.set(view.sx * 0.5 + 0.5, 0.55); look.uTime.value = still ? 0 : time; look.uRoom.value = 0.75; look.uDark.value = 1 - ease(view.see * 1.4);
        const px = post.main.height / h;
        rays.share.uSize.value.set(post.main.width, post.main.height); rays.share.uWide.value = px * Math.min(1.25, Math.max(0.85, h / 760));
        sky.share.uSize.value = Math.max(1, look.uSize.value.y / 900) * (post.main.height / Math.max(1, look.uSize.value.y));
    }
    function draw() {
        renderer.setRenderTarget(post.main);
        renderer.clear();
        renderer.render(scene, camera);
        post.render(renderer);
        rays.sent();
    }
    function fit() {
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2, Math.max(1, Math.sqrt(CANVAS / (w * h)))), cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio)), size = renderer.getSize(new Vector2());
        if (size.x !== cw || size.y !== ch) renderer.setSize(cw, ch, false);
        post.size(cw, ch, Math.min(1, Math.sqrt(MOST / (cw * ch))) * detail);
        camera.aspect = w / h; camera.updateProjectionMatrix();
        dirty = true;
    }
    const inFront = (lon, lat, k = 1) => { onGlobe(lon, lat, v).multiplyScalar(k).applyQuaternion(earth.globe.quaternion); up.copy(v).normalize(); const face = up.dot(point.copy(camera.position).sub(v).normalize()); v.project(camera); return [(v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h, face]; };

    return {
        view, camera, renderer,
        /** far: how far away; sx: how far aside the globe stands, from -1 to 1. */
        size(width, height, place = {}) { if (!width || !height) return; Object.assign(view, place); if (width === w && height === h) { dirty = true; return; } w = width; h = height; fit(); },
        fire: (from, to, band, more) => { dirty = true; return rays.fire(from, to, band, { still, ...more }); },
        clear() { rays.clear(); dirty = true; },
        places(sources, stations) { ground.places(sources, stations); dirty = true; },
        hours(list) { dais.hours(list); dirty = true; },
        clock(t) { dais.turn(t); dirty = true; },
        /** Where a place is on the screen: [x, y, how much it faces the viewer]. */
        spot: inFront,
        /** The place under a point of the screen (-1 to 1 each), or null. */
        under(x, y) { ray.setFromCamera(new Vector2(x, -y), camera); if (!ray.ray.intersectSphere(ball, point)) return null; point.applyQuaternion(q.copy(earth.globe.quaternion).invert()); return [Math.atan2(point.x, point.z) / RAD, Math.asin(point.y) / RAD]; },
        /** Turned by hand, in degrees. */
        drag(lon, lat) { view.lon = wrap(view.lon + lon); view.lat = Math.max(-68, Math.min(68, view.lat + lat)); dirty = true; },
        hold() { held = true; speed.lon = speed.lat = 0; },
        release(lon = 0, lat = 0) { held = false; speed.lon = still ? 0 : lon; speed.lat = still ? 0 : lat; turning = 0; dirty = true; },
        spin(on) { spin = on && !still; dirty = true; },
        zoom: (k) => { view.zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], k)); dirty = true; return view.zoom; },
        ZOOM,
        touch() { dirty = true; },
        detail: () => detail,
        /** Finer pictures of the Earth, one at a time. */
        async finer() {
            if (!wantsFine(w)) return;
            for await (const [name, blob] of fineFiles()) {
                const t = picture(Promise.resolve(blob), sharp, kind(name));
                await t.userData.fill();
                if (gone) { t.dispose(); return; }
                renderer.initTexture(t); earth.finer(name, t); dirty = true;
                await new Promise((r) => { setTimeout(r, 250); });
            }
        },
        /** One step. Slow machines get fewer pixels, not fewer frames. */
        frame(seconds, watch = true) {
            if (failed || gone || !w) return;
            const ms = seconds * 1000, paused = ms >= 900;
            if (still) { if (dirty) { dirty = false; pose(0); draw(); } return; }
            crawl = watch && ms >= 200 && !paused ? crawl + 1 : 0;
            if (crawl > 4) { fail("Too slow to be smooth."); return; }
            if (watch) {
                slow = ms > 21 && ms < 200 ? slow + (ms > 48 ? 3 : 1) : Math.max(0, slow - 0.25);
                quick = ms < 19 ? quick + 1 : 0;
                if (slow > 16 && detail > 0.5) { detail = Math.max(0.5, detail * 0.85); slow = quick = 0; wait = Math.min(1200, wait * 2); fit(); }
                else if (quick > wait && detail < 1) { detail = Math.min(1, detail / 0.85); quick = 0; fit(); }
                if (slow > 90 && ms > 48) { fail("Too slow to be smooth."); return; }
            }
            dirty = false;
            pose(Math.min(seconds, 0.05));
            draw();
        },
        dispose,
    };
}
