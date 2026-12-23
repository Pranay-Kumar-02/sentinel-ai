// Turns each theme's few chosen colours into the full token set, so every page
// follows docs/SENTINEL_VISUAL_DIRECTION.md: a dark room, one pale "lit" surface
// for evidence, red and amber kept for alerts, and text that meets its contrast target.

// ── Colour maths ──────────────────────────────────────────────────────────────

function toRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
}

function toHex(rgb) {
    return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a, b, amount) {
    const [x, y] = [toRgb(a), toRgb(b)];
    return toHex(x.map((c, i) => c + (y[i] - c) * amount));
}

function alpha(hex, opacity) {
    return `rgba(${toRgb(hex).join(",")},${opacity})`;
}

function luminance(hex) {
    const [r, g, b] = toRgb(hex).map((c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

/** The first step from `from` towards `to` that reaches `ratio` on every surface. */
function readable(from, to, surfaces, ratio) {
    for (let step = 0; step <= 1; step += 0.02) {
        const colour = mix(from, to, step);
        if (surfaces.every((s) => contrast(colour, s) >= ratio)) return colour;
    }
    return to;
}

// ── Palettes ──────────────────────────────────────────────────────────────────
// Cyber SOC, Black Nebula and Phantom White are specified in full. The others
// give a page colour and an accent; the rest is worked out from those two.

const PALETTES = {
    cyber: {
        page: "#0a101a", panel: "#101926", raised: "#172435", line: "#2b3b51", control: "#687d96",
        text: "#edf3f9", sub: "#b3c1d1", meta: "#8d9fb3", accent: "#9cd3f2",
        lit: "#e9eff3", litLine: "#c3ced8", onLit: "#0f1927", onLitSub: "#475970",
        globe: ["#33506f", "#1f3450", "#111d2d", "#0c1420"], land: ["#dbe9f5", "#9db6cf", "#5d7692"], map: "#49617d",
    },
    nebula: {
        page: "#080709", panel: "#121013", raised: "#1e1a1f", line: "#383139", control: "#85798a",
        text: "#f6f1ec", sub: "#c9bfc6", meta: "#a396a2", accent: "#d9b8e8",
        lit: "#f3ece2", litLine: "#d9cdbf", onLit: "#1b1517", onLitSub: "#665a5c",
        globe: ["#5a3f58", "#39283b", "#1a141c", "#0d0a0e"], land: ["#f3e4ea", "#b89fb5", "#75637a"], map: "#5d4e60",
    },
    phantom: {
        page: "#f1f5f6", panel: "#ffffff", raised: "#e6edef", line: "#d0dade", control: "#6d8088",
        text: "#14252b", sub: "#435860", meta: "#4f636a", accent: "#0b5f75", onAccent: "#ffffff",
        lit: "#ffffff", litLine: "#d0dade", onLit: "#14252b", onLitSub: "#435860",
        globe: ["#dfe9ec", "#c6d6db", "#a9bec5", "#93abb3"], land: ["#1f4552", "#3c626e", "#5f818b"], map: "#8aa3ab",
    },
    midnight: derive("#0d1020", "#aab6ff"),
    matrix: derive("#0a1510", "#7fdda0"),
    emergency: derive("#1b0f10", "#ffab98"),
    arctic: derive("#0c1a26", "#a5dcf7"),
    aurora: derive("#120f22", "#8fe3cf"),
    enterprise: derive("#10161f", "#9cc0ff"),
};

function derive(page, accent) {
    const tint = mix("#ffffff", accent, 0.12);
    const panel = mix(page, tint, 0.055);
    const raised = mix(page, tint, 0.11);
    const surfaces = [page, panel, raised];
    return {
        page, panel, raised, accent,
        line: mix(page, tint, 0.19),
        control: readable(mix(page, tint, 0.35), tint, surfaces, 3),
        text: mix(tint, "#ffffff", 0.4),
        sub: readable(mix(page, tint, 0.66), tint, surfaces, 7),
        meta: readable(mix(page, tint, 0.5), tint, surfaces, 5),
        lit: tint, litLine: mix(tint, page, 0.18), onLit: mix(page, "#000000", 0.2),
        onLitSub: readable(mix(tint, page, 0.6), page, [tint], 5),
        globe: [mix(page, accent, 0.3), mix(page, accent, 0.17), mix(page, accent, 0.07), page],
        land: [tint, mix(page, tint, 0.65), mix(page, tint, 0.42)], map: mix(page, tint, 0.36),
    };
}

// Result colours are the same in every theme: colour is evidence, not decoration.
const STATUS = {
    dark: { critical: "#ff6f61", dangerous: "#ff6f61", suspicious: "#f7b84b", low: "#a4c3e8", safe: "#86d3b4" },
    light: { critical: "#b3261e", dangerous: "#b3261e", suspicious: "#755000", low: "#2f5b8c", safe: "#1a6b45" },
};

const NONE = "rgba(0,0,0,0)";
const DISPLAY = "'Archivo Variable', Arial, sans-serif";
const BODY = "B612, Verdana, sans-serif";
const flat = (colour) => `linear-gradient(${colour}, ${colour})`;

// ── Refine ────────────────────────────────────────────────────────────────────

export function refineTheme(theme) {
    const p = PALETTES[theme.id];
    if (!p) return theme;
    const s = STATUS[theme.isLight ? "light" : "dark"];
    const tone = (name, colour) => ({ [name]: colour, [`${name}Glow`]: NONE, [`${name}Soft`]: alpha(colour, 0.1) });
    const verdict = (color) => ({ color, glow: NONE, bg: alpha(color, 0.08), border: alpha(color, 0.45) });

    return {
        ...theme,
        bg: p.page, bgMid: p.page, bgSurface: p.raised, bgGlass: p.panel, bgCard: p.panel, bgInput: p.page,
        border: p.line, borderCard: p.line, borderHover: p.control, borderGlow: p.accent,
        control: p.control, onAccent: p.onAccent ?? p.onLit,
        lit: p.lit, litLine: p.litLine, onLit: p.onLit, onLitSub: p.onLitSub, globe: p.globe, land: p.land, map: p.map,

        ...tone("accent", p.accent), accentPrimary: p.accent,
        // Older components ask for these by name; none of them carries a meaning.
        ...tone("purple", p.accent), ...tone("teal", p.accent), ...tone("pink", p.accent),
        ...tone("blue", s.low), ...tone("green", s.safe), ...tone("amber", s.suspicious),
        ...tone("orange", s.dangerous), ...tone("red", s.critical),

        text: p.text, textSub: p.sub, textMuted: p.meta, textDim: p.meta,

        // Main buttons are the lit surface, so the accent stays free for links and data.
        gradientPrimary: flat(theme.isLight ? p.accent : p.lit), gradientAccent: flat(p.accent),
        gradientDanger: flat("#b3261e"), gradientSafe: flat(s.safe), gradientWarning: flat(s.suspicious),
        gradientGlass: "none", gradientHero: "none", gradientCard: "none",

        glowPrimary: "none", glowCard: "none", glowDanger: "none", glowSafe: "none",

        fontDisplay: DISPLAY, fontBody: BODY, fontAccent: BODY, fontMono: BODY,
        backdropBlur: "none", navBg: p.page, sidebarBg: p.page,

        verdicts: {
            SAFE: verdict(s.safe), SUSPICIOUS: verdict(s.suspicious), DANGEROUS: verdict(s.dangerous),
            CRITICAL: verdict(s.critical), UNKNOWN: verdict(p.sub),
        },
    };
}
