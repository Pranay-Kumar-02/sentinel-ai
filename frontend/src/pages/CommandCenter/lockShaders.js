// The surfaces of the opening scene. Colours are real light amounts (no upper limit)
// until the last pass, which adds the glare of bright parts and applies a film curve.

import { FLOOR, LOCK, REACH, SIZES } from "./cloth.js";
import { DIAL } from "./lock.js";

const f = (x) => Number(x).toFixed(4);
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`;
// Bright values are folded below one, so an edge between dark and very bright stays smooth.
const FOLD = `
vec3 fold(vec3 c) { c = min(max(c, 0.0), 60.0); return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unfold(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.012); }
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
`;
const LIGHT = `${HEAD}
uniform vec3 uCam, uKey;
uniform float uTime, uGlow;
uniform sampler2DShadow uShade;
uniform mat4 uLamp;
const vec3 ICE = vec3(0.26, 0.84, 1.00);
const vec3 KEY = vec3(-0.4963, 0.8005, 0.3362);
${FOLD}${NOISE}
float soft(vec2 p, vec2 c, vec2 h, float s) { vec2 d = abs(p - c) - h; return smoothstep(s, -s, d.x) * smoothstep(s, -s, d.y); }
// The studio as seen in a reflection: a large soft box above with a hot middle, a cold strip
// behind, a thin one at the side, and a faint card in front.
vec3 studio(vec3 d, float r) {
  float up = d.y, a = atan(d.x, d.z);
  vec3 c = mix(vec3(0.0035, 0.0045, 0.0055), vec3(0.030, 0.037, 0.043), smoothstep(-0.2, 1.0, up));
  vec2 s = d.xz / max(up + 0.30, 0.05), q = s - vec2(-0.70, 0.50) - uKey.xz;
  float box = soft(q, vec2(0.0), vec2(0.36, 0.25), 0.05 + r * 0.9) * step(0.0, up);
  c += vec3(0.97, 0.99, 1.00) * (2.4 + 3.4 * exp(-dot(q, q) * 7.0)) * box / (1.0 + r * 1.5);
  float strip = soft(vec2(a, up), vec2(2.25, 0.34), vec2(0.17, 0.55), 0.04 + r * 0.55);
  c += vec3(0.40, 0.86, 1.00) * (2.6 + 1.6 * smoothstep(-0.2, 0.8, up)) * strip / (1.0 + r * 1.2);
  c += vec3(0.80, 0.92, 1.00) * 1.5 * soft(vec2(a, up), vec2(-1.45, 0.30), vec2(0.06, 0.60), 0.025 + r * 0.45) / (1.0 + r * 1.2);
  c += vec3(0.75, 0.90, 1.00) * 0.075 * soft(vec2(a, up), vec2(0.55, 0.10), vec2(0.75, 0.34), 0.25 + r * 0.4);
  return c;
}
/** How much of the key light gets past the lock and the moving cover. */
float lit(vec3 p, vec3 n) {
  vec3 s = (uLamp * vec4(p + n * 0.018, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(s, vec3(0.002))) || any(greaterThan(s, vec3(0.998)))) return 1.0;
  float sum = 0.0;
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0) * 0.0052; sum += texture(uShade, vec3(s.xy + r * vec2(cos(a), sin(a)), s.z - 0.0016)); }
  return sum / 12.0;
}
float ggx(vec3 n, vec3 v, vec3 l, float a) {
  vec3 h = normalize(v + l); float nh = max(dot(n, h), 0.0), d = nh * nh * (a * a - 1.0) + 1.0;
  return a * a / (3.1416 * d * d) * max(dot(n, l), 0.0) / (4.0 * max(dot(n, v), 0.08) + 0.1);
}
`;

export const CLOTH_VS = `${HEAD}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in vec3 aTan; layout(location = 3) in vec4 aAt; layout(location = 4) in float aSheet;
uniform mat4 uView; uniform float uTime, uGust;
out vec3 vPos, vNor, vTan; out vec4 vAt; flat out float vSheet;
void main() {
  vec3 p = aPos;
  if (aSheet < 3.5) {
    // Only what hangs free may sway: not the top, and not what lies on the floor. All
    // sheets follow the same wave, or one would cut through the next.
    float free = smoothstep(-0.10, -0.70, p.y) * smoothstep(${f(FLOOR + 0.03)}, ${f(FLOOR + 0.40)}, p.y), a = atan(p.z, p.x);
    float w = sin(uTime * 0.7 + a * 3.0) * 0.6 + sin(uTime * 1.13 - a * 5.0 + p.y * 2.0) * 0.4;
    p.xz += normalize(p.xz + 1e-5) * free * w * (0.007 + 0.028 * uGust);
  }
  vPos = p; vNor = aNor; vTan = aTan; vAt = aAt; vSheet = aSheet;
  gl_Position = uView * vec4(p, 1.0);
}`;

export const CLOTH_FS = `${LIGHT}
in vec3 vPos, vNor, vTan; in vec4 vAt; flat in float vSheet;
uniform float uShow;
out vec4 color;
/** The lock as the satin mirrors it: a dark block with its lit groove. */
vec4 mirrored(vec3 p, vec3 r) {
  vec3 half_ = vec3(${f(LOCK.w)}, ${f(LOCK.h / 2)}, ${f(LOCK.d)}), o = p - vec3(0.0, half_.y, 0.0), k = 1.0 / (r + sign(r) * 1e-5 + 1e-6);
  vec3 a = (-half_ - o) * k, b = (half_ - o) * k, lo = min(a, b), hi = max(a, b);
  float n = max(max(lo.x, lo.y), lo.z), e = min(min(hi.x, hi.y), hi.z);
  if (e < max(n, 0.0)) return vec4(0.0);
  float way = max(n, 0.0), y = p.y + r.y * way - 0.195, wide = 0.030 + way * 0.16;
  // The stand hides the lock from whatever hangs below its edge.
  return vec4(vec3(0.008, 0.010, 0.012) + ICE * uGlow * 0.085 / wide * exp(-y * y / (wide * wide)), smoothstep(0.0, 0.16, e - way) * smoothstep(-0.45, -0.10, p.y));
}
void main() {
  vec3 v = normalize(uCam - vPos), n = normalize(vNor);
  if (dot(n, v) < 0.0) n = -n;
  vec3 t = normalize(vTan - n * dot(n, vTan)), b = cross(n, t);
  float size = vSheet < 0.5 ? ${f(SIZES[0])} : vSheet < 1.5 ? ${f(SIZES[1])} : vSheet < 2.5 ? ${f(SIZES[2])} : vSheet < 3.5 ? ${f(SIZES[3])} : ${f(SIZES[4])};
  vec2 at = vAt.xy * size;

  // Threads: uneven along their length, and seen one by one only from near.
  float slub = noise(vec2(at.x * 7.0 + vSheet * 5.0, at.y * 240.0)) * 0.55 + noise(vec2(at.x * 19.0, at.y * 560.0)) * 0.45;
  float dense = at.y * 210.0, near_ = 1.0 - smoothstep(0.22, 0.60, fwidth(dense));
  float yarn = sin(dense * 6.2832) * near_;
  n = normalize(n + b * yarn * 0.10 + b * (slub - 0.5) * 0.045);

  // The hem: turned over once and sewn down with a visible stitch.
  vec2 q = min(at, size - at); float edge = min(q.x, q.y), px = fwidth(edge) * 1.2, along = q.x < q.y ? at.y : at.x;
  vec3 outward = q.x < q.y ? t * (at.x < size * 0.5 ? -1.0 : 1.0) : b * (at.y < size * 0.5 ? -1.0 : 1.0);
  float ditch = smoothstep(0.006 + px, 0.0, abs(edge - 0.030)), roll = smoothstep(0.010, 0.0, edge), step_ = fract(along * 58.0);
  float dash = smoothstep(0.0, 0.12, step_) * smoothstep(0.74, 0.62, step_), stitch = smoothstep(0.0017 + px, 0.0006, abs(edge - 0.026)) * dash / (1.0 + px * 260.0);
  float pucker = sin(along * 58.0 * 6.2832) * smoothstep(0.04, 0.0, abs(edge - 0.030)) * (1.0 - smoothstep(0.2, 0.6, fwidth(along * 58.0)));
  n = normalize(n - outward * ditch * 0.24 + outward * roll * 0.7 + (q.x < q.y ? b : t) * pucker * 0.07);

  vec3 base = vec3(0.0070, 0.0080, 0.0094), shine = vec3(0.90, 0.96, 1.00); float gloss = 1.0;
  if (vSheet < 0.5) { base = vec3(0.0034, 0.0042, 0.0050); gloss = 0.72; }
  else if (vSheet < 1.5) { base = vec3(0.0009, 0.0064, 0.0086); shine = vec3(0.40, 0.88, 1.00); gloss = 1.0; }
  else if (vSheet < 2.5) { base = vec3(0.0120, 0.0140, 0.0160); gloss = 1.1; }

  float sky = vAt.z, key = vAt.w;
  if (vSheet > 3.5) { sky = mix(sky, 1.0, uShow); key = mix(key, 1.0, uShow); }
  key = min(key, lit(vPos, n));
  float hollow = sky; sky *= sky * 0.55 + 0.45;

  // Satin: long floating threads run one way, so every light is drawn out across them.
  float nv = clamp(dot(n, v), 0.02, 1.0), fres = 0.046 + 0.52 * pow(1.0 - nv, 5.0);
  vec3 mirror = vec3(0.0); float rough = vSheet < 0.5 ? 0.30 : 0.24;
  for (int i = 0; i < 5; i++) {
    float o = float(i - 2), w = i == 2 ? 0.30 : (i == 1 || i == 3) ? 0.22 : 0.13;
    vec3 m = normalize(n + b * o * 0.115), r = reflect(-v, m); vec4 k = vSheet > 3.5 ? vec4(0.0) : mirrored(vPos, r);
    // A fold cannot mirror what the next fold hides.
    float seen = smoothstep(0.0, 0.55, hollow + r.y * 0.35 + 0.05) * mix(1.0, mix(sky, key, 0.6), smoothstep(-0.1, 0.5, r.y));
    mirror += mix(studio(r, rough), k.rgb, k.a) * w * seen;
  }
  vec3 c = mirror * shine * fres * gloss * (0.70 + 0.60 * slub) * 1.75;

  vec3 kd = normalize(KEY + uKey), rim = normalize(vec3(0.85, 0.35, -0.70));
  float nl = max(dot(n, kd), 0.0), nr = max(dot(n, rim), 0.0);
  c += base * (nl * key * 2.6 + sky * 0.40 * (0.55 + 0.45 * n.y) + 0.10 * max(-n.y, 0.0) * hollow);
  c += base * vec3(0.45, 0.9, 1.0) * nr * sky * 1.7;
  // Fuzz that lights up at a flat angle (Estevez and Kulla, 2017).
  vec3 h = normalize(kd + v); float sn = sqrt(max(1.0 - pow(dot(n, h), 2.0), 0.0));
  c += (base * 1.2 + 0.004) * shine * 4.3 * pow(sn, 2.9) / (6.283 * 4.0 * max(nl + nv - nl * nv, 0.08)) * nl * key;

  // Light from the groove of the lock, on the cloth around it or through the cover.
  vec2 far = max(abs(vPos.xz) - vec2(0.28, 0.10), 0.0); float d = max(length(far) - 0.15, 0.0), dy = vPos.y - 0.195;
  vec3 to = normalize(vec3(-sign(vPos.x) * far.x, -dy, -sign(vPos.z) * far.y) + 1e-4);
  float close = 1.0 / (0.020 + d * d * 3.2 + dy * dy * 2.0);
  if (vSheet > 3.5) c += ICE * uGlow * 0.13 * exp(-abs(dy) * 13.0) * exp(-d * 8.0) * (0.70 + 0.6 * slub) * (1.0 - uShow * 0.6);
  else c += ICE * uGlow * close * max(dot(n, to) * 0.75 + 0.25, 0.0) * sky * (base * 0.9 + 0.0030 * shine) * step(-0.5, vPos.y);

  c *= 1.0 - 0.30 * ditch * (1.0 - stitch);
  c = mix(c, c * 1.25 + shine * 0.007 * sky * (0.4 + key), stitch);
  c += roll * shine * 0.012 * sky;
  float shown = vSheet > 3.5 ? 1.0 - smoothstep(1.75, 2.35, vPos.y) : 1.0;
  color = vec4(fold(c * 1.55) * shown, shown);
}`;

const TURN = `
uniform float uTurn, uOpen;
/** The shackle lifts and swings round its right leg; the dial turns round its own axis. */
void place(inout vec3 p, inout vec3 n, float part) {
  if (part > 0.5 && part < 1.5) {
    float up = smoothstep(0.0, 0.45, uOpen) * 0.13, t = -smoothstep(0.35, 1.0, uOpen) * 0.62, c = cos(t), s = sin(t);
    p.x -= ${f(LOCK.leg)};
    p = vec3(c * p.x + s * p.z, p.y + up, -s * p.x + c * p.z); n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
    p.x += ${f(LOCK.leg)};
  } else if (part > 2.5 && part < 4.5) {
    float c = cos(uTurn), s = sin(uTurn); vec2 q = p.xy - vec2(0.0, ${f(DIAL.y)});
    p.xy = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(0.0, ${f(DIAL.y)}); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  }
}`;

export const LOCK_VS = `${HEAD}
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNor; layout(location = 2) in float aPart;
uniform mat4 uView;
${TURN}
centroid out vec3 vPos, vRaw, vNor, vRawNor; out vec3 vBend; flat out float vPart;
void main() {
  vec3 p = aPos, n = aNor; place(p, n, aPart);
  vPos = p; vRaw = aPos; vNor = vBend = n; vRawNor = aNor; vPart = aPart;
  gl_Position = uView * vec4(p, 1.0);
}`;

export const LOCK_FS = `${LIGHT}
centroid in vec3 vPos, vRaw, vNor, vRawNor; in vec3 vBend; flat in float vPart;
uniform float uTurn, uBusy;
uniform samplerCube uProbe; uniform sampler2D uPlate, uFace, uWear;
out vec4 color;
/** What the metal mirrors: the studio above, the draped cloth below. */
vec3 around(vec3 p, vec3 r, float rough) {
  vec3 c = studio(r, rough);
  if (r.y < 0.25) {
    float far = min((p.y - 0.05) / max(-r.y, 0.06), 1.6);
    vec4 k = textureLod(uProbe, p + r * max(far, 0.05) - vec3(0.0, 0.45, 0.0), rough * 7.0);
    if (k.a > 0.01) c = mix(c, unfold(k.rgb / k.a), k.a);
  }
  return c;
}
void main() {
  vec3 v = normalize(uCam - vPos), n = normalize(vNor), glow = vec3(0.0), axis = vec3(0.0, 1.0, 0.0), f0 = vec3(0.098, 0.107, 0.117);
  float rough = 0.13, spread = 0.10, dark = 1.0, part = floor(vPart + 0.5), dy = abs(vPos.y - 0.195) - 0.013;
  // Wear: fine scratches and a slightly uneven polish.
  vec3 an = abs(vRawNor); vec2 wuv = an.z > 0.6 ? vRaw.xy : an.y > 0.6 ? vRaw.xz : vRaw.zy;
  vec4 wear = texture(uWear, wuv * 1.35); rough += (wear.g - 0.5) * 0.10;

  if (part == 0.0) {
    // Brushed along the plates.
    if (an.y < 0.6) { float line = noise(vec2((vRaw.x + vRaw.z) * 11.0, vRaw.y * 520.0)) * 0.6 + noise(vec2((vRaw.x + vRaw.z) * 30.0, vRaw.y * 1100.0)) * 0.4; n = normalize(n + axis * (line - 0.5) * 0.09); }
    else { axis = vec3(0.0, 0.0, 1.0); float g = noise(vRaw.xz * vec2(14.0, 520.0)); n = normalize(n + axis * (g - 0.5) * 0.08); }
    if (an.y > 0.3 && an.y < 0.95) { spread = 0.03; rough = 0.06; f0 *= 1.7; }
    n = normalize(n + (vec3(wear.r, wear.b, 0.0) - 0.5) * vec3(0.10, 0.10, 0.0));
    if (vRawNor.z > 0.95) {
      // Engraving: its depth is a picture, its walls come from the slope.
      vec2 uv = vec2(vRaw.x / ${f(LOCK.w * 2)} + 0.5, 1.0 - vRaw.y / ${f(LOCK.h)}), e = 1.0 / vec2(textureSize(uPlate, 0));
      vec2 plate = texture(uPlate, uv).rg; float cut = plate.r;
      vec2 slope = vec2(texture(uPlate, uv + vec2(e.x, 0.0)).r - texture(uPlate, uv - vec2(e.x, 0.0)).r, texture(uPlate, uv - vec2(0.0, e.y)).r - texture(uPlate, uv + vec2(0.0, e.y)).r);
      n = normalize(n + vec3(slope * 0.9, 0.0)); dark *= 1.0 - 0.72 * cut; rough += cut * 0.2;
      glow += vec3(0.62, 0.72, 0.78) * plate.g * 0.20;
    }
    dark *= mix(0.45, 1.0, smoothstep(-0.03, 0.10, vPos.y));
  } else if (part == 1.0) {
    f0 = vec3(0.235, 0.252, 0.270); rough = 0.045 + (wear.g - 0.5) * 0.06; spread = 0.02;
    n = normalize(n + (vec3(wear.r, wear.b, wear.r) - 0.5) * 0.045);
    dark = mix(0.22, 1.0, smoothstep(0.735, 0.80, vRaw.y));
    float rings = smoothstep(0.004, 0.001, abs(abs(vRaw.y - 0.90) - 0.016)) * step(vRaw.y, 0.95); dark *= 1.0 - 0.7 * rings;
  } else if (part == 3.0) {
    f0 = vec3(0.200, 0.215, 0.232); rough = 0.08; spread = 0.05;
  } else if (part == 4.0) {
    vec2 q = vec2(vRaw.x, vRaw.y - ${f(DIAL.y)}); float r = length(q); vec2 o = q / max(r, 1e-4);
    // Turned on a lathe: rings, so the light makes two bright fans.
    float ring = noise(vec2(r * 1500.0, 3.0)) - 0.5; float cs = cos(uTurn), sn = sin(uTurn); vec2 oo = vec2(cs * o.x - sn * o.y, sn * o.x + cs * o.y);
    axis = vec3(oo, 0.0); n = normalize(n + axis * ring * 0.10); spread = 0.20; rough = 0.10; f0 = vec3(0.070, 0.077, 0.085);
    float mark = texture(uFace, q / ${f(DIAL.r * 2)} * vec2(1.0, -1.0) + 0.5).r;
    f0 = mix(f0, vec3(0.05), mark); glow += vec3(0.60, 0.70, 0.75) * mark * 0.34;
    float px = length(fwidth(q)) * 0.8, hub = length(q), slit = length(vec2(q.x, max(abs(q.y) - 0.033, 0.0)));
    float edge = smoothstep(px, 0.0, abs(hub - 0.066) - 0.0022); dark *= 1.0 - 0.8 * edge;
    dark *= mix(1.0, 0.06, smoothstep(0.0125 + px, 0.0125, slit)); glow *= smoothstep(0.012, 0.02, slit);
    glow += (ICE * 2.3 + 0.22) * smoothstep(0.0072 + px, 0.0062, slit) * uGlow + ICE * 0.040 * exp(-slit * 46.0) * uGlow;
  } else if (part == 5.0) {
    f0 = vec3(0.220, 0.235, 0.252); rough = 0.09; spread = 0.04;
  } else if (part == 6.0) {
    f0 = vec3(0.03); rough = 0.40; spread = 0.0; dark = 0.8;
  } else {
    // The lit groove. While something is typed, a brighter spot runs round it.
    float a = atan(vPos.z, vPos.x), run = pow(0.5 + 0.5 * cos(a - uTime * 5.0), 8.0), core = smoothstep(0.013, 0.004, abs(vPos.y - 0.195));
    glow = (ICE * (0.75 + 2.1 * core) + 0.26 * core) * uGlow * mix(1.0, 0.45 + 1.7 * run, uBusy);
    dark = 0.05;
  }
  // The groove lights the edges beside it.
  if (part == 0.0) glow += ICE * uGlow * (0.42 * exp(-max(dy, 0.0) * 95.0) * smoothstep(0.1, 0.9, abs(n.y)) + 0.012 * exp(-max(dy, 0.0) * 26.0));

  // A sharp edge smaller than a pixel mirrors a wide part of the room.
  rough = min(rough + min(length(fwidth(vBend)) * 0.45, 0.45), 0.8);
  float nv = clamp(dot(n, v), 0.03, 1.0), sun = lit(vPos, normalize(vNor));
  vec3 fr = mix(f0, vec3(0.92), pow(1.0 - nv, 5.0)) * mix(0.30, 1.0, smoothstep(0.03, 0.30, nv)), c = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float o = float(i - 2), w = i == 2 ? 0.30 : (i == 1 || i == 3) ? 0.22 : 0.13;
    vec3 r = reflect(-v, normalize(n + axis * o * spread));
    c += around(vPos, r, max(rough, 0.03)) * w * mix(1.0, 0.35 + 0.65 * sun, smoothstep(0.2, 0.7, r.y));
  }
  c *= fr;
  vec3 kd = normalize(KEY + uKey);
  c += fr * vec3(1.0, 0.99, 0.97) * 1.1 * ggx(n, v, kd, 0.10 + rough) * sun + f0 * 0.05 * max(dot(n, kd), 0.0) * sun;
  c += fr * vec3(0.45, 0.88, 1.0) * 0.9 * ggx(n, v, normalize(vec3(0.85, 0.35, -0.70)), 0.12 + rough);
  color = vec4(fold(c * dark * 1.55 + glow), 1.0);
}`;

export const FLOOR_VS = `${HEAD}
uniform mat4 uView; out vec3 vPos;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; vPos = vec3(q.x, 0.0, q.y) * ${f(REACH)} + vec3(0.0, ${f(FLOOR)}, 0.0); gl_Position = uView * vec4(vPos, 1.0); }`;
export const FLOOR_FS = `${LIGHT}
in vec3 vPos; uniform sampler2D uGround; out vec4 color;
void main() {
  vec3 v = normalize(uCam - vPos), n = vec3(0.0, 1.0, 0.0);
  vec2 g = texture(uGround, vPos.xz / ${f(REACH * 2)} + 0.5).rg; float r = length(vPos.xz * vec2(0.92, 1.0));
  // Honed dark stone.
  float grain = noise(vPos.xz * 9.0) * 0.5 + noise(vPos.xz * 31.0) * 0.3 + noise(vPos.xz * 120.0) * 0.2;
  n = normalize(n + vec3(noise(vPos.xz * 46.0) - 0.5, 0.0, noise(vPos.zx * 46.0) - 0.5) * 0.035);
  float key = min(g.g, lit(vPos, n)), nv = max(dot(n, v), 0.05), fres = 0.04 + 0.70 * pow(1.0 - nv, 5.0);
  float pool = exp(-pow(length(vPos.xz - vec2(-0.25, 0.35)) / 1.75, 2.0) * 1.6);
  vec3 c = vec3(0.0125, 0.0145, 0.0165) * (0.65 + 0.7 * grain) * (key * 1.9 * pool + g.r * g.r * 0.28);
  c += studio(reflect(-v, n), 0.30) * fres * g.r * (0.55 + 0.7 * grain) * 0.8;
  float seen = smoothstep(${f(REACH * 0.96)}, 1.15, r);
  color = vec4(fold(c * 1.55) * seen, seen);
}`;

/** Depth only, seen from the key light. */
export const DEPTH_VS = `${HEAD}
layout(location = 0) in vec3 aPos; layout(location = 2) in float aPart;
uniform mat4 uView; uniform bool uMetal;
${TURN}
void main() { vec3 p = aPos, n = vec3(0.0); if (uMetal) place(p, n, aPart); gl_Position = uView * vec4(p, 1.0); }`;
export const DEPTH_FS = `${HEAD}void main() {}`;

export const QUAD_VS = `${HEAD}out vec2 vUv; void main() { vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }`;
/** Makes a picture half as large; the first time it keeps only what is brighter than white paper. */
export const DOWN_FS = `${HEAD}${FOLD}
in vec2 vUv; uniform sampler2D uFrom; uniform bool uFirst; out vec4 color;
vec3 get(vec2 o) { vec4 t = texture(uFrom, vUv + o / vec2(textureSize(uFrom, 0))); if (!uFirst) return t.rgb; vec3 c = min(unfold(t.rgb), 14.0); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(0.95, 2.6, l); }
void main() { color = vec4(get(vec2(0)) * 0.25 + (get(vec2(-1, -1)) + get(vec2(1, -1)) + get(vec2(-1, 1)) + get(vec2(1, 1))) * 0.125 + (get(vec2(-2, 0)) + get(vec2(2, 0)) + get(vec2(0, -2)) + get(vec2(0, 2))) * 0.0625, 1.0); }`;
export const UP_FS = `${HEAD}
in vec2 vUv; uniform sampler2D uFrom; uniform float uForce; out vec4 color;
void main() { vec2 e = 1.0 / vec2(textureSize(uFrom, 0)); vec3 c = texture(uFrom, vUv).rgb * 4.0;
  for (int i = 0; i < 4; i++) { vec2 d = vec2(i & 1, i >> 1) * 2.0 - 1.0; c += texture(uFrom, vUv + d * e).rgb + texture(uFrom, vUv + (i < 2 ? vec2(d.x, 0.0) : vec2(0.0, i == 2 ? -1.0 : 1.0)) * e).rgb * 2.0; }
  color = vec4(c / 16.0 * uForce, 1.0); }`;
export const FILM_FS = `${HEAD}${FOLD}${NOISE}
in vec2 vUv; uniform sampler2D uFrom, uGlare; out vec4 color;
vec3 film(vec3 x) { x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); return pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2)); }
void main() {
  vec4 t = texture(uFrom, vUv); vec3 g = texture(uGlare, vUv).rgb * 0.30;
  vec3 c = t.a > 0.003 ? unfold(t.rgb / t.a) : vec3(0.0);
  // Outside the objects only the glare is added, on top of the page behind.
  vec3 air = film(g * 0.9) * smoothstep(0.0, 0.02, max(g.r, max(g.g, g.b)));
  // The floor melts into the page at both sides.
  t.a *= mix(1.0, smoothstep(0.0, 0.20, vUv.x) * smoothstep(1.0, 0.92, vUv.x), smoothstep(0.62, 0.36, vUv.y));
  color = vec4(film(c + g) * t.a + air * (1.0 - t.a) + (hash(gl_FragCoord.xy) - 0.5) / 255.0 * t.a, t.a);
}`;
