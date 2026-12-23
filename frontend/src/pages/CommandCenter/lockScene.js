// The opening scene of the home page: a machined lock on four draped sheets of dark
// satin, under a cover that is pulled away. Plain WebGL 2, no library.
//
// The sheets were draped and shaded once (art/drape.mjs). The cover is real cloth,
// worked out in clothWorker.js while it moves. Each picture is drawn in this order:
// shadows seen from the key light, the scene in high range, glare, film curve.

import { GROUND } from "./cloth.js";
import { buildLock } from "./lock.js";
import { faceMap, plateMap, wearMap } from "./lockMarks.js";
import { CLOTH_FS, CLOTH_VS, DEPTH_FS, DEPTH_VS, DOWN_FS, FILM_FS, FLOOR_FS, FLOOR_VS, LOCK_FS, LOCK_VS, QUAD_VS, UP_FS } from "./lockShaders.js";

/** The drawing context, or null without WebGL 2. The first call decides its settings. */
export const pen = (canvas) => canvas.getContext?.("webgl2", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "high-performance" });

const MOST = 1.2e6, SHADOW = 1024, PROBE = 128, LEVELS = 5;

function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return { p, at: new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(p, k)) }) };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const spring = (s, to, stiff, damp, dt) => { s.v += ((to - s.x) * stiff - s.v * damp) * dt; s.x += s.v * dt; };

/** From the world to the picture. flat: no perspective, for the lamp. */
function lens(eye, look, up, fx, fy, near, far, flat) {
    const z = unit([0, 1, 2].map((k) => eye[k] - look[k])), x = unit(cross(up, z)), y = cross(z, x), m = new Float32Array(16);
    const a = flat ? 2 / (near - far) : (far + near) / (near - far), b = flat ? (far + near) / (near - far) : (2 * far * near) / (near - far);
    for (let c = 0; c < 4; c++) {
        const Z = c < 3 ? z[c] : -dot(z, eye);
        m[c * 4] = (c < 3 ? x[c] : -dot(x, eye)) * fx; m[c * 4 + 1] = (c < 3 ? y[c] : -dot(y, eye)) * fy;
        m[c * 4 + 2] = Z * a + (c === 3 ? b : 0); m[c * 4 + 3] = flat ? (c === 3 ? 1 : 0) : -Z;
    }
    return m;
}
const triangles = (m) => { const o = new Uint32Array((m - 1) ** 2 * 6); for (let j = 0, k = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++, k += 6) { const a = j * m + i, b = a + m; o.set([a, b, a + 1, a + 1, b, b + 1], k); } return o; };
const LAMP = lens([-2.98, 4.80, 2.02], [0, 0.1, 0], [0, 0, 1], 1 / 1.75, 1 / 1.75, 1, 11, true);

/**
 * Draws the scene into a canvas. file comes from art/drape.mjs. The shaders are built
 * in the background: onReady comes with the first picture, onFail when the graphics
 * card refuses or is too slow even at half the detail.
 */
export function createScene(canvas, file, { still = false, onReady = () => {}, onFail = () => {} } = {}) {
    const gl = pen(canvas);
    let state = "building", waiting, sheets = null;
    const fail = (why) => { if (state === "gone" || state === "failed") return; state = "failed"; cancelAnimationFrame(frame); clearTimeout(waiting); worker?.terminate(); onFail(why); };
    let frame = 0, worker = null;
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) { waiting = setTimeout(() => fail("No high-range pictures.")); return { size() {}, play() {}, aim() {}, scroll() {}, busy() {}, cover() {}, detail: () => 0, destroy() { state = "gone"; clearTimeout(waiting); } }; }

    const background = gl.getExtension("KHR_parallel_shader_compile");
    const cloth = program(gl, CLOTH_VS, CLOTH_FS), metal = program(gl, LOCK_VS, LOCK_FS), stone = program(gl, FLOOR_VS, FLOOR_FS), depth = program(gl, DEPTH_VS, DEPTH_FS);
    const down = program(gl, QUAD_VS, DOWN_FS), up = program(gl, QUAD_VS, UP_FS), film = program(gl, QUAD_VS, FILM_FS), all = [cloth, metal, stone, depth, down, up, film];
    let w = 0, h = 0, detail = 1, slow = 0, playing = false, last = 0, time = 3, probed = false;

    function build() {
        if (state !== "building") return;
        if (!sheets || (background && !all.every(({ p }) => gl.getProgramParameter(p, background.COMPLETION_STATUS_KHR)))) { waiting = setTimeout(build, 30); return; }
        const bad = all.find(({ p }) => !gl.getProgramParameter(p, gl.LINK_STATUS));
        if (bad) { fail(gl.getProgramInfoLog(bad.p) || gl.getAttachedShaders(bad.p).map((s) => gl.getShaderInfoLog(s)).join(" ") || "The shaders could not be linked."); return; }
        state = "ready";
        if (playing) frame = requestAnimationFrame(tick);
        if (w) { draw(); onReady(); }
    }
    waiting = setTimeout(build, 0);
    canvas.addEventListener("webglcontextlost", () => fail("The graphics context was lost."));

    // ── Meshes ──
    const mesh = (values, idx, sizes, use) => {
        const v = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce((a, x) => a + x, 0) * 4;
        gl.bindVertexArray(v);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, values, use);
        sizes.reduce((o, s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride, o); return o + s * 4; }, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { v, b, count: idx.length, type: idx instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
    };
    const model = buildLock(), lock = mesh(model.data, model.index, [3, 3, 1], gl.STATIC_DRAW), empty = gl.createVertexArray();
    let cover = null, room = null, asked = false, owed = 0;
    const veil = { on: !still, phase: "rest", show: 0 };

    worker = new Worker(new URL("./clothWorker.js", import.meta.url), { type: "module" });
    worker.onerror = () => fail("The cloth could not be worked out.");
    worker.onmessage = ({ data }) => {
        if (state === "gone" || state === "failed") return;
        if (data.error) { fail(data.error); return; }
        if (data.sheets) {
            const net = triangles(data.fine), shape = [3, 3, 3, 4, 1];
            sheets = data.sheets.map((s) => mesh(s, net, shape, gl.STATIC_DRAW));
            cover = mesh(data.cover, triangles(data.coverFine), shape, gl.DYNAMIC_DRAW);
            room = data.cover;
            gl.bindTexture(gl.TEXTURE_2D, ground);
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, GROUND, GROUND, 0, gl.RG, gl.UNSIGNED_BYTE, data.ground);
            return;
        }
        asked = false;
        room = data.room;
        if (data.moved) { gl.bindBuffer(gl.ARRAY_BUFFER, cover.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, room); }
        // The answer of a step sent before the cover was thrown again is out of date.
        if (veil.stale) veil.stale = false;
        else Object.assign(veil, { on: data.on, phase: data.phase, show: data.show });
    };
    worker.postMessage({ file });

    // ── Pictures the shaders read and write ──
    const texture = (kind, min, mag, wrap) => { const t = gl.createTexture(); gl.bindTexture(kind, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(kind, k, v); return t; };
    const ground = texture(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    const marks = [plateMap, faceMap, wearMap].map((make) => {
        const t = texture(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, make === wearMap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        const fill = () => { gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, make()); gl.generateMipmap(gl.TEXTURE_2D); };
        fill();
        return { t, fill };
    });
    // The engraving is drawn again once the page's typeface is there.
    document.fonts?.load("600 40px 'Archivo Variable'", "S0").then(() => { if (state === "gone" || state === "failed") return; marks[0].fill(); marks[1].fill(); if (state === "ready" && !playing) draw(); }).catch(() => {});

    const shade = texture(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    const shadeTo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadeTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0);
    gl.drawBuffers([gl.NONE]);

    const probe = texture(gl.TEXTURE_CUBE_MAP, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(PROBE) + 1, gl.RGBA16F, PROBE, PROBE);

    const samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] ?? 0);
    let into = null, glare = [];
    function picture(tw, th) {
        const t = texture(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), to = gl.createFramebuffer();
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, tw, th);
        gl.bindFramebuffer(gl.FRAMEBUFFER, to);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        return { t, to, w: tw, h: th };
    }
    function drop() {
        for (const p of [into?.out, ...glare]) if (p) { gl.deleteTexture(p.t); gl.deleteFramebuffer(p.to); }
        if (into) { gl.deleteFramebuffer(into.to); gl.deleteRenderbuffer(into.c); gl.deleteRenderbuffer(into.d); }
    }
    function fit() {
        const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1.2), 2, Math.sqrt(MOST / (w * h))) * detail;
        const cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio));
        if (into && cw === canvas.width && ch === canvas.height) return;
        canvas.width = cw; canvas.height = ch;
        drop();
        into = { to: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer(), out: picture(cw, ch) };
        gl.bindFramebuffer(gl.FRAMEBUFFER, into.to);
        for (const [b, format, spot] of [[into.c, gl.RGBA16F, gl.COLOR_ATTACHMENT0], [into.d, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
            gl.bindRenderbuffer(gl.RENDERBUFFER, b);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, cw, ch);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, spot, gl.RENDERBUFFER, b);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { fail("The high-range picture was refused."); return; }
        glare = [];
        for (let k = 1, gw = cw, gh = ch; k <= LEVELS; k++) { gw = Math.max(1, gw >> 1); gh = Math.max(1, gh >> 1); glare.push(picture(gw, gh)); }
    }

    // ── Movement ──
    let aimAt = null, before = null, pull = 0, busy = false;
    const at = (x) => ({ x, v: 0 }), yaw = at(0), pitch = at(0), gust = at(0), glow = at(still ? 1 : 0.35), open = at(0), turn = at(0), work = at(0), rise = at(0), nearer = at(still ? 0 : 1);
    function step(dt) {
        const box = canvas.getBoundingClientRect(), idle = !aimAt;
        const ax = idle ? 0.35 * Math.sin(time * 0.23) : Math.max(-1.6, Math.min(1.6, (aimAt[0] - box.left - box.width / 2) / (box.width / 2)));
        const ay = idle ? 0.15 * Math.sin(time * 0.31) : Math.max(-1.4, Math.min(1.4, (aimAt[1] - box.top - box.height / 2) / (box.height / 2)));
        const speed = aimAt && before ? Math.min(1, Math.hypot(aimAt[0] - before[0], aimAt[1] - before[1]) / 60) : 0;
        before = aimAt && [...aimAt];
        const hidden = veil.on && veil.phase !== "pull";
        spring(yaw, ax, 14, 7, dt);
        spring(pitch, ay, 14, 7, dt);
        spring(gust, Math.max(speed, veil.phase === "pull" && veil.on ? 0.9 : 0), 9, 4.5, dt);
        spring(glow, hidden ? 0.35 : 1, 16, 5, dt);
        spring(open, busy || pull > 0.35 ? 1 : 0, 34, 9, dt);
        spring(turn, busy || pull > 0.35 ? -1.5708 : 0, 26, 8, dt);
        spring(work, busy ? 1 : 0, 20, 9, dt);
        spring(rise, ease(pull), 30, 10, dt);
        spring(nearer, hidden ? 1 : 0, 3.2, 3.4, dt);
    }

    const paint = (m) => { gl.bindVertexArray(m.v); gl.drawElements(gl.TRIANGLES, m.count, m.type, 0); };
    const read = (unit_, kind, t, spot) => { gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(kind, t); gl.uniform1i(spot, unit_); };
    function begin({ p, at: u }, view, eye) {
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.uView, false, view);
        gl.uniformMatrix4fv(u.uLamp, false, LAMP);
        gl.uniform3fv(u.uCam, eye);
        gl.uniform3f(u.uKey, yaw.x * 0.16, 0, pitch.x * 0.10);
        gl.uniform1f(u.uTime, time);
        gl.uniform1f(u.uGlow, Math.max(0, glow.x));
        read(0, gl.TEXTURE_2D, shade, u.uShade);
        return u;
    }
    function drape(view, eye, withCover) {
        const u = begin(cloth, view, eye);
        gl.uniform1f(u.uGust, gust.x);
        gl.uniform1f(u.uShow, veil.show);
        if (withCover) paint(cover);
        for (const s of [3, 2, 1, 0]) paint(sheets[s]);
    }
    const clear = (to, cw, ch) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); };

    /** The cloth as seen from inside the lock, once, for the metal to mirror. */
    function look() {
        const to = gl.createFramebuffer(), d = gl.createRenderbuffer(), eye = [0, 0.45, 0];
        gl.bindRenderbuffer(gl.RENDERBUFFER, d);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, PROBE, PROBE);
        [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((dir, k) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, to);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + k, probe, 0);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
            clear(to, PROBE, PROBE);
            drape(lens(eye, eye.map((x, i) => x + dir[i]), k === 2 ? [0, 0, 1] : k === 3 ? [0, 0, -1] : [0, -1, 0], 1, 1, 0.05, 20), eye, false);
        });
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, probe);
        gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
        gl.deleteFramebuffer(to);
        gl.deleteRenderbuffer(d);
        probed = true;
    }

    function draw() {
        if (state !== "ready" || !into) return;
        gl.enable(gl.DEPTH_TEST);
        // 1. What the key light sees.
        gl.bindFramebuffer(gl.FRAMEBUFFER, shadeTo);
        gl.viewport(0, 0, SHADOW, SHADOW);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depth.p);
        gl.uniformMatrix4fv(depth.at.uView, false, LAMP);
        gl.uniform1f(depth.at.uTurn, turn.x);
        gl.uniform1f(depth.at.uOpen, Math.max(0, open.x));
        gl.uniform1i(depth.at.uMetal, 1);
        paint(lock);
        if (veil.on) { gl.uniform1i(depth.at.uMetal, 0); paint(cover); }
        if (!probed) look();

        // 2. The scene. A narrow canvas is filmed from further away, so nothing is cut at the sides.
        const a = 0.46 + yaw.x * 0.17, b = 0.225 + pitch.x * 0.050 + rise.x * 0.12, far = (7.75 + nearer.x * 0.6 + Math.max(0, open.x) * 0.45) * Math.max(1, (0.95 * h) / w), aim = [0, 0.05 + Math.max(0, open.x) * 0.075 + rise.x * 0.12, 0], f = 1 / Math.tan(0.22);
        const eye = [aim[0] + Math.sin(a) * Math.cos(b) * far, aim[1] + Math.sin(b) * far, aim[2] + Math.cos(a) * Math.cos(b) * far], view = lens(eye, aim, [0, 1, 0], (f * h) / w, f, 2, 26);
        clear(into.to, canvas.width, canvas.height);
        const u = begin(metal, view, eye);
        gl.uniform1f(u.uTurn, turn.x);
        gl.uniform1f(u.uOpen, Math.max(0, open.x));
        gl.uniform1f(u.uBusy, work.x);
        read(1, gl.TEXTURE_CUBE_MAP, probe, u.uProbe);
        marks.forEach(({ t }, k) => read(2 + k, gl.TEXTURE_2D, t, u[["uPlate", "uFace", "uWear"][k]]));
        paint(lock);
        drape(view, eye, veil.on);
        read(5, gl.TEXTURE_2D, ground, begin(stone, view, eye).uGround);
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, into.to);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into.out.to);
        gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

        // 3. Glare: smaller and smaller pictures of the bright parts, added up again.
        gl.disable(gl.DEPTH_TEST);
        const pass = (prog, from, to) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to?.to ?? null); gl.viewport(0, 0, to?.w ?? canvas.width, to?.h ?? canvas.height); read(0, gl.TEXTURE_2D, from.t, prog.at.uFrom); gl.drawArrays(gl.TRIANGLES, 0, 3); };
        gl.useProgram(down.p);
        glare.forEach((g, k) => { gl.uniform1i(down.at.uFirst, k === 0); pass(down, k ? glare[k - 1] : into.out, g); });
        gl.useProgram(up.p);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let k = LEVELS - 1; k > 0; k--) { gl.uniform1f(up.at.uForce, 0.85); pass(up, glare[k], glare[k - 1]); }
        gl.disable(gl.BLEND);

        // 4. Onto the page.
        gl.useProgram(film.p);
        read(1, gl.TEXTURE_2D, glare[0].t, film.at.uGlare);
        gl.activeTexture(gl.TEXTURE0);
        pass(film, into.out, null);
        gl.bindVertexArray(null);
    }

    function tick(now) {
        frame = requestAnimationFrame(tick);
        const ms = last ? now - last : 16;
        last = now;
        // A slow machine gets fewer pixels, not fewer frames.
        slow = ms > 21 && ms < 200 ? slow + 1 : Math.max(0, slow - 0.08);
        if (slow > 14 && detail > 0.5) { detail *= 0.84; slow = 0; fit(); }
        if (slow > 90 && ms > 45) { fail("Too slow to be smooth."); return; }
        const dt = Math.min(ms, 50) / 1000;
        time += dt;
        if (veil.on) {
            owed = Math.min(owed + dt, 0.05);
            if (!asked && room) { asked = true; worker.postMessage({ dt: owed, room }, [room.buffer]); owed = 0; }
        }
        for (let k = 0; k < 2; k++) step(dt / 2);
        draw();
    }

    return {
        size(width, height) {
            if (!width || !height || state === "failed" || (width === w && height === h)) return;
            const first = !w;
            w = width; h = height;
            fit(); draw();
            if (first && state === "ready") onReady();
        },
        play(on) {
            if (on === playing) return;
            playing = on;
            last = 0;
            if (!on) cancelAnimationFrame(frame);
            else if (state === "ready") frame = requestAnimationFrame(tick);
        },
        aim(x, y) { aimAt = x === null ? null : [x, y]; },
        scroll(k) { pull = k; },
        /** The lock opens and its light runs round while something is typed. */
        busy(on) { busy = on; },
        /** Throws the cover over the lock again; it is pulled away after a moment. */
        cover() { if (veil.on || state !== "ready") return; worker.postMessage({ cover: true }); Object.assign(veil, { on: true, phase: "fall", show: 1, stale: asked }); },
        detail: () => detail,
        destroy() { state = "gone"; clearTimeout(waiting); cancelAnimationFrame(frame); worker.terminate(); gl.getExtension("WEBGL_lose_context")?.loseContext(); },
    };
}
