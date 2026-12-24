// From light to picture: glare of the bright parts, the bend and colour split of a
// scene change, the room behind, the film curve and fine grain.

import { AddEquation, AdditiveBlending, CustomBlending, HalfFloatType, NoBlending, OneFactor, OneMinusConstantAlphaFactor, ShaderMaterial, Vector2, WebGLRenderTarget } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { FOLD } from "./materials";

const LEVELS = 5, VS = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader, more) => new FullScreenQuad(new ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, ...more }));

export function createPost(samples) {
    const big = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples });
    // main: the moving picture, smaller on slow machines. fine: one sample of the still, always
    // full size. sum: the mean of all samples so far.
    const main = big(), sum = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
    let fine = null, full = [4, 4];
    const glare = Array.from({ length: LEVELS }, () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false }));
    const down = pass({ uFrom: { value: null }, uFirst: { value: false } }, `${FOLD}
        varying vec2 vUv; uniform sampler2D uFrom; uniform bool uFirst;
        vec3 get(vec2 o) { vec4 t = texture2D(uFrom, vUv + o / vec2(textureSize(uFrom, 0))); if (!uFirst) return t.rgb; vec3 c = min(unfold(t.rgb), 14.0); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(1.1, 4.0, l); }
        void main() { gl_FragColor = vec4(get(vec2(0)) * 0.25 + (get(vec2(-1, -1)) + get(vec2(1, -1)) + get(vec2(-1, 1)) + get(vec2(1, 1))) * 0.125 + (get(vec2(-2, 0)) + get(vec2(2, 0)) + get(vec2(0, -2)) + get(vec2(0, 2))) * 0.0625, 1.0); }`);
    const up = pass({ uFrom: { value: null } }, `varying vec2 vUv; uniform sampler2D uFrom;
        void main() { vec2 e = 1.0 / vec2(textureSize(uFrom, 0)); vec3 c = texture2D(uFrom, vUv).rgb * 4.0;
          c += (texture2D(uFrom, vUv + vec2(e.x, 0.0)).rgb + texture2D(uFrom, vUv - vec2(e.x, 0.0)).rgb + texture2D(uFrom, vUv + vec2(0.0, e.y)).rgb + texture2D(uFrom, vUv - vec2(0.0, e.y)).rgb) * 2.0;
          c += texture2D(uFrom, vUv + e).rgb + texture2D(uFrom, vUv - e).rgb + texture2D(uFrom, vUv + vec2(e.x, -e.y)).rgb + texture2D(uFrom, vUv - vec2(e.x, -e.y)).rgb;
          gl_FragColor = vec4(c / 16.0 * 0.85, 1.0); }`, { blending: AdditiveBlending });
    const add = pass({ uFrom: { value: null }, uPart: { value: 1 } }, `varying vec2 vUv; uniform sampler2D uFrom; uniform float uPart;
        void main() { gl_FragColor = texture2D(uFrom, vUv) * uPart; }`, { transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusConstantAlphaFactor, blendAlpha: 1 });
    const look = {
        uFrom: { value: main.texture }, uGlare: { value: glare[0].texture }, uSize: { value: new Vector2(1, 1) }, uTime: { value: 0 },
        uSpot: { value: new Vector2(0.7, 0.5) }, uRoom: { value: 1 }, uRush: { value: 0 }, uBend: { value: 0 }, uDark: { value: 0 }, uGrain: { value: 1 }, uSmall: { value: false }, uMoving: { value: true },
    };
    const film = pass(look, `${FOLD}
        varying vec2 vUv; uniform sampler2D uFrom, uGlare; uniform vec2 uSize, uSpot; uniform float uTime, uRoom, uRush, uBend, uDark, uGrain; uniform bool uSmall, uMoving;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        vec3 curve(vec3 x) { x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2)); }
        vec3 open(vec4 t) { return t.a > 0.003 ? unfold(t.rgb / t.a) * t.a : unfold(t.rgb); }
        // A smaller picture is enlarged with a curve through sixteen points, not with straight lines.
        vec4 seen(vec2 uv) {
          if (!uSmall) return texture2D(uFrom, uv);
          vec2 size = vec2(textureSize(uFrom, 0)), at = uv * size, mid = floor(at - 0.5) + 0.5, f = at - mid;
          vec2 a = f * (-0.5 + f * (1.0 - 0.5 * f)), b = 1.0 + f * f * (-2.5 + 1.5 * f), c = f * (0.5 + f * (2.0 - 1.5 * f)), d = f * f * (-0.5 + 0.5 * f), e = b + c;
          vec2 p0 = (mid - 1.0) / size, p1 = (mid + c / e) / size, p2 = (mid + 2.0) / size;
          vec4 t = texture2D(uFrom, vec2(p1.x, p0.y)) * e.x * a.y + texture2D(uFrom, vec2(p0.x, p1.y)) * a.x * e.y + texture2D(uFrom, p1) * e.x * e.y + texture2D(uFrom, vec2(p2.x, p1.y)) * d.x * e.y + texture2D(uFrom, vec2(p1.x, p2.y)) * e.x * d.y;
          return clamp(t / (e.x * a.y + a.x * e.y + e.x * e.y + d.x * e.y + e.x * d.y), 0.0, 1.0);
        }
        // Moving pictures get what is left of the steps along edges blurred, along the edge only.
        vec4 smoothed(vec2 uv) {
          vec4 here = seen(uv);
          vec2 e = 1.0 / vec2(textureSize(uFrom, 0)); const vec3 L = vec3(0.3, 0.59, 0.11);
          float a = dot(texture2D(uFrom, uv - e).rgb, L), b = dot(texture2D(uFrom, uv + vec2(e.x, -e.y)).rgb, L), c = dot(texture2D(uFrom, uv + vec2(-e.x, e.y)).rgb, L), d = dot(texture2D(uFrom, uv + e).rgb, L), m = dot(here.rgb, L);
          float low = min(m, min(min(a, b), min(c, d))), high = max(m, max(max(a, b), max(c, d)));
          if (high - low < max(0.05, high * 0.14)) return here;
          vec2 dir = vec2(c + d - a - b, a + c - b - d);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03, 0.008)), -6.0, 6.0) * e;
          vec4 p = 0.5 * (texture2D(uFrom, uv - dir / 6.0) + texture2D(uFrom, uv + dir / 6.0)), q = p * 0.5 + 0.25 * (texture2D(uFrom, uv - dir * 0.5) + texture2D(uFrom, uv + dir * 0.5));
          float l = dot(q.rgb, L);
          return l < low || l > high ? p : q;
        }
        void main() {
          float wide = uSize.x / uSize.y; vec2 mid = (vUv - uSpot) * vec2(wide, 1.0); float r = length(mid);
          vec2 uv = vUv;
          // Glass between the two scenes: facets that shift the picture in small steps.
          if (uBend > 0.002) { vec2 cell = mid / max(r, 1e-3) * 2.2 + r * 5.0; vec2 o = vec2(noise(cell + 3.0), noise(cell + 17.0)) - 0.5; uv += o * uBend * 0.11 * smoothstep(0.04, 0.6, r); }
          // One lamp behind the object, and the dark room around it.
          vec2 q = mid * vec2(0.92, 1.0); float lamp = exp(-dot(q, q) * 5.5), haze = exp(-dot(q, q) * 1.35);
          vec3 room = vec3(0.0026, 0.0032, 0.0037) + (vec3(0.0070, 0.0180, 0.0235) * lamp + vec3(0.0018, 0.0048, 0.0064) * haze) * uRoom;
          vec4 t;
          if (uRush > 0.002) {
            // Flying: light is drawn out from the middle, and its colours come apart.
            vec2 dir = (uv - uSpot) * uRush * 0.13; vec3 sum = vec3(0.0), all = vec3(0.0); float a = 0.0; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            for (int i = 0; i < 14; i++) { float k = (float(i) + j) / 14.0; vec4 s = texture2D(uFrom, uv - dir * k); vec3 w = vec3(smoothstep(1.0, 0.1, k), 1.0 - abs(k * 2.0 - 1.0) * 0.7, smoothstep(0.0, 0.9, k)) + 0.95; sum += open(s) * w; all += w; a += s.a / 14.0; }
            t = vec4(sum / all, a); t.rgb += room * (1.0 - a);
            // Otherwise the colour is unfolded with its coverage still in it. Without, a half
            // covered pixel at a bright edge would be as white as a full one: a jagged edge.
          } else { t = uMoving ? smoothed(uv) : seen(uv); t.rgb = unfold(t.rgb) + room * (1.0 - t.a); }
          vec3 c = t.rgb + texture2D(uGlare, uv).rgb * 0.15;
          c *= 1.0 - 0.34 * smoothstep(0.55, 1.25, length((vUv - 0.5) * vec2(1.15, 1.0)) * 1.4);
          c = curve(c * 1.25) * (1.0 - uDark);
          c += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 57.0) - 0.5) * (0.012 * uGrain + 1.0 / 255.0);
          gl_FragColor = vec4(c, 1.0);
        }`);

    return {
        main, look,
        /** Every pass with the target it draws into, to be prepared ahead. */
        passes: () => [[down, glare[0]], [up, glare[0]], [add, sum], [film, null]].map(([p, to]) => [p.material, to]),
        /** w × h: the canvas. scale: how much smaller the moving picture is. */
        size(w, h, scale = 1) { full = [w, h]; main.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))); sum.setSize(w, h); fine?.setSize(w, h); look.uSize.value.set(w, h); glare.forEach((g, k) => g.setSize(Math.max(1, w >> (k + 1)), Math.max(1, h >> (k + 1)))); },
        /** Where the next sample of the still is drawn. */
        sample() { if (main.width === full[0] && main.height === full[1]) return main; if (!fine) { fine = big(); fine.setSize(...full); } return fine; },
        /** Adds sample number n (from 0) to the still. */
        collect(renderer, from, n) {
            const clear = renderer.autoClear; renderer.autoClear = false;
            add.material.uniforms.uFrom.value = from.texture; add.material.uniforms.uPart.value = 1 / (n + 1); add.material.blendAlpha = 1 / (n + 1);
            renderer.setRenderTarget(sum); add.render(renderer);
            renderer.autoClear = clear;
        },
        render(renderer, still = false) {
            const source = still ? sum : main;
            look.uSmall.value = source.width < full[0]; look.uMoving.value = !still;
            const go = (p, from, to) => { p.material.uniforms.uFrom.value = from.texture; renderer.setRenderTarget(to); p.render(renderer); };
            const clear = renderer.autoClear; renderer.autoClear = false;
            glare.forEach((g, k) => { down.material.uniforms.uFirst.value = k === 0; go(down, k ? glare[k - 1] : source, g); });
            for (let k = LEVELS - 1; k > 0; k--) go(up, glare[k], glare[k - 1]);
            go(film, source, null);
            renderer.autoClear = clear;
        },
        dispose() { for (const x of [main, sum, ...glare, down, up, add, film]) x.dispose(); fine?.dispose(); for (const x of [down, up, add, film]) x.material.dispose(); },
    };
}
