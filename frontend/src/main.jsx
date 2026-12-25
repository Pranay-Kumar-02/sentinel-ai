// Starts the app. The motion setting is applied before the first paint.

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

import { applyReducedMotion, isMotionReduced } from "./hooks/useMotionReduced";
import { watchInstall } from "./utils/install";

// Fonts are served by the app itself, so no visitor data goes to a font host.
import "@fontsource-variable/archivo/standard.css";
import "@fontsource/b612/latin-400.css";
import "@fontsource/b612/latin-700.css";
import "@fontsource/b612-mono/latin-400.css";
import "./colors.css";
import "./base.css";
import "./nightside.css";
import "./folder.css";

applyReducedMotion(isMotionReduced());
watchInstall();

// ── Mount ──────────────────────────────────────────────────────────────────────

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);