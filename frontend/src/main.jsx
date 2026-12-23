// Starts the app. The theme and the motion setting are applied before the first paint.

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

import { initTheme } from "./themes/index";
import { applyReducedMotion, isMotionReduced } from "./hooks/useMotionReduced";

// Fonts are served by the app itself, so no visitor data goes to a font host.
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/b612/latin-400.css";
import "@fontsource/b612/latin-700.css";
import "@fontsource/b612-mono/latin-400.css";
import "./base.css";
import "./nightside.css";
import "./site2.css";

// Runs before React mounts, so the first paint already has the right theme.
initTheme();
applyReducedMotion(isMotionReduced());

// ── Mount ──────────────────────────────────────────────────────────────────────

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);