// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — main.jsx
// Application entry point. Initializes theme + keyframes before first paint
// to avoid any flash of unstyled content.
// ─────────────────────────────────────────────────────────────────────────────

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

import { initTheme } from "./themes/index";
import { injectKeyframes } from "./animations/keyframes";
import { applyReducedMotion, isMotionReduced } from "./hooks/useMotionReduced";

// Fonts are served by the app itself, so no visitor data goes to a font host.
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/b612/latin-400.css";
import "@fontsource/b612/latin-700.css";
import "@fontsource/b612-mono/latin-400.css";
import "./App.css";
import "./nightside.css";

// ── Pre-render initialization ─────────────────────────────────────────────────
// Both run synchronously before React mounts, so the very first paint
// already has the correct theme CSS variables and all @keyframes available.

initTheme();
injectKeyframes();
applyReducedMotion(isMotionReduced());

// ── Mount ──────────────────────────────────────────────────────────────────────

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);