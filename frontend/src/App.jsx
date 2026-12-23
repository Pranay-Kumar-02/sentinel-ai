// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — App.jsx (v2.2 — FIXED)
// Fixes in this version:
//   1. Sidebar navigation → black screen (70% of pages):
//      PageRenderer's `pageProps` map only assigned props to 3 of 10 routes
//      ("/", "/scanner", "/about"). The other 7 pages received an empty {}
//      props object. Any of those pages calling a prop function that was
//      undefined (e.g. onVerdict, onNavigate) threw a render error. With no
//      Error Boundary anywhere in the tree, React silently unmounted the
//      whole app → black screen, no console message.
//      Fix: every route now receives the full, consistent prop set
//      (onNavigate, onOpenCopilot, onVerdict). Extra unused props are
//      harmless — pages that don't need them simply ignore them.
//   2. Added a proper ErrorBoundary wrapping each page's Suspense boundary.
//      If a page still throws for any reason, you now get a visible fallback
//      panel with the actual error message + a "back to Command Center"
//      action, instead of a silent black screen. This makes any future page
//      bug immediately diagnosable from the UI itself.
//   3. Sidebar navigation — Suspense stays INSIDE AnimatePresence (per-page
//      Suspense boundary) so lazy page components never suspend during the
//      exit animation.
//   4. Gradient text block — gradient text uses CSS vars + display:
//      inline-block + color:transparent instead of JS gradient strings.
//   5. The app shows as soon as it is ready: no timed start-up screen. The
//      system cursor always stays visible.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useLayoutEffect, useCallback, useRef, Suspense, lazy, Component } from "react";

// ── Providers ──────────────────────────────────────────────────────────────────
import { ThemeProvider, useThemeSwitcher } from "./context/ThemeContext";
import { CursorProvider } from "./context/CursorContext";

// ── Hooks ──────────────────────────────────────────────────────────────────────
import { useParticlesEnabled } from "./hooks/useLocalStorage";
import { useSentinelShortcuts } from "./hooks/useKeyboard";
import { useIsMobile } from "./hooks/useIsMobile";
import { applyReducedMotion, useMotionReduced } from "./hooks/useMotionReduced";

// ── Layout — eager (needed on first paint) ────────────────────────────────────
import Background from "./components/Background";
import SmartCursor from "./components/Cursor/SmartCursor";
import CursorTrail from "./components/Cursor/CursorTrail";
import PhoneTabs from "./components/Shell/PhoneTabs";
import SourceStrip from "./components/Shell/SourceStrip";
import TopBar, { ToolRow } from "./components/Shell/TopBar";
import CommandPalette from "./components/CommandPalette/CommandPalette";
import Workspace from "./pages/Workspace";
import BreachMonitor from "./pages/Workspace/BreachMonitor";
import TyposquatWatchdog from "./pages/Workspace/TyposquatWatchdog";
import CVEPulse from "./pages/Workspace/CVEPulse";
import DependencyRisk from "./pages/Workspace/DependencyRisk";
import CTWatch from "./pages/Workspace/CTWatch";
import CommandCheck from "./pages/Workspace/CommandCheck";
import WorkflowAudit from "./pages/Workspace/WorkflowAudit";
import SecretScanner from "./pages/Workspace/SecretScanner";
import QRSafeScanner from "./pages/Workspace/QRSafeScanner";
import SentinelScore from "./pages/Workspace/SentinelScore";
// ── Pages — lazy (code-splitting) ─────────────────────────────────────────────
const CommandCenter = lazy(() => import("./pages/CommandCenter"));
const ThreatScanner = lazy(() => import("./pages/ThreatScanner"));
const ForensicsLab = lazy(() => import("./pages/ForensicsLab"));
const EmailAnalyzer = lazy(() => import("./pages/EmailAnalyzer"));
const OsintRecon = lazy(() => import("./pages/OsintRecon"));
const Intelligence = lazy(() => import("./pages/Intelligence"));
const History = lazy(() => import("./pages/History"));
const Learn = lazy(() => import("./pages/Learn"));
const Settings = lazy(() => import("./pages/Settings"));
const About = lazy(() => import("./pages/About"));
const PersonalDashboard = lazy(() => import("./pages/PersonalDashboard"));
const EasyCheck = lazy(() => import("./pages/EasyCheck"));


// AICopilot — graceful fallback if not yet built
const AICopilot = lazy(() =>
  import("./components/AICopilot/AICopilot").catch(() => ({
    default: () => null,
  }))
);

// ── Route map ──────────────────────────────────────────────────────────────────
const ROUTES = {
  "/": CommandCenter,
  "/scanner": ThreatScanner,
  "/forensics": ForensicsLab,
  "/email": EmailAnalyzer,
  "/osint": OsintRecon,
  "/intelligence": Intelligence,
  "/history": History,
  "/learn": Learn,
  "/settings": Settings,
  "/about": About,
  "/workspace": Workspace,
  "/breach": BreachMonitor,
  "/typosquat": TyposquatWatchdog,
  "/cve": CVEPulse,
  "/deps": DependencyRisk,
  "/ctwatch": CTWatch,
  "/cmdcheck": CommandCheck,
  "/workflows": WorkflowAudit,
  "/secrets": SecretScanner,
  "/qrscanner": QRSafeScanner,
  "/score": SentinelScore,
  "/dashboard": PersonalDashboard,
  "/easy": EasyCheck,
};

const PAGE_TITLES = {
  "/": "Overview — Sentinel AI",
  "/scanner": "Threat Scanner — Sentinel AI",
  "/forensics": "Forensics Lab — Sentinel AI",
  "/email": "Email Analyzer — Sentinel AI",
  "/osint": "OSINT Recon — Sentinel AI",
  "/intelligence": "Live Intelligence — Sentinel AI",
  "/history": "Scan History — Sentinel AI",
  "/learn": "Security Training — Sentinel AI",
  "/settings": "Settings — Sentinel AI",
  "/about": "About — Sentinel AI",
  "/workspace": "Workspace — Sentinel AI",
  "/breach": "Breach Monitor — Sentinel AI",
  "/typosquat": "Look-alike Domains — Sentinel AI",
  "/cve": "CVE Pulse — Sentinel AI",
  "/deps": "Dependency Risk — Sentinel AI",
  "/ctwatch": "Certificate Watch — Sentinel AI",
  "/cmdcheck": "Command Check — Sentinel AI",
  "/workflows": "Workflow Audit — Sentinel AI",
  "/secrets": "Secret Scanner — Sentinel AI",
  "/qrscanner": "QR Safe Scanner — Sentinel AI",
  "/score": "Sentinel Score — Sentinel AI",
  "/dashboard": "Personal Dashboard — Sentinel AI",
  "/easy": "Is This Safe? — Sentinel AI",

};

// ── Page loader fallback ───────────────────────────────────────────────────────
function PageLoader() {
  return <p role="status" className="ns-page-wait">Opening the page</p>;
}

// ── ErrorBoundary — catches render errors in any page and shows a visible
//    fallback instead of letting React silently unmount to a black screen.
//    Keyed by `resetKey` (the current path) so navigating away/back clears
//    the error state automatically. ────────────────────────────────────────────
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("[Sentinel] Page crashed:", error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    // Reset error state whenever the route changes so the boundary doesn't
    // stay "stuck" after the user navigates elsewhere and back.
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 24,
          textAlign: "center",
        }}>
          <span style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.78rem",
            color: "#ff5c5c",
          }}>
            Module failed to render
          </span>
          <span style={{
            fontFamily: "var(--font-mono)",
            fontSize: "0.78rem",
            opacity: 0.7,
            maxWidth: 480,
            wordBreak: "break-word",
          }}>
            {String(this.state.error?.message ?? this.state.error ?? "Unknown error")}
          </span>
          <button
            onClick={() => window.__sentinelNavigate?.("/")}
            style={{
              marginTop: 8,
              padding: "8px 18px",
              fontFamily: "var(--font-mono)",
              fontSize: "0.78rem",
              background: "transparent",
              border: "1px solid currentColor",
              borderRadius: 6,
              cursor: "pointer",
              opacity: 0.85,
            }}
          >
            Back to Command Center
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

// ── PageRenderer — every route gets the full, consistent prop set. Pages
//    that don't use a given prop simply ignore it — this is what fixed the
//    black-screen bug, since 7 of 10 routes previously received {} and
//    crashed if they called an undefined prop function. ─────────────────────────
function PageRenderer({ path, navigate, onOpenCopilot, onVerdict }) {
  const Component = ROUTES[path];
  if (!Component) return null;

  const commonProps = {
    onNavigate: navigate,
    onOpenCopilot,
    onVerdict,
  };

  return (
    <ErrorBoundary resetKey={path}>
      <Suspense fallback={<PageLoader />}>
        <Component {...commonProps} />
      </Suspense>
    </ErrorBoundary>
  );
}

// ── AppShell ───────────────────────────────────────────────────────────────────
function AppShell() {
  const { themeId, themes, setTheme } = useThemeSwitcher();
  // Five modes and the search field need about 1000 px side by side.
  const compact = useIsMobile(1001);
  const reduced = useMotionReduced();
  useLayoutEffect(() => applyReducedMotion(reduced), [reduced]);
  // Always-mounted parts restart with this key, so running loops stop at once.
  const motionKey = reduced ? "still" : "moving";
  const [effectsOn] = useParticlesEnabled();
  const pointerEffects = effectsOn && !reduced;

  const [path, setPath] = useState(() => {
    const current = window.location.pathname;
    return ROUTES[current] ? current : "/";
  });
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [particleMode, setParticleMode] = useState("idle");
  const [activeVerdict, setActiveVerdict] = useState(null);
  const verdictTimerRef = useRef(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // ── navigate — THE only routing function ──────────────────────────────────
  const navigate = useCallback((newPath) => {
    if (!ROUTES[newPath]) return;
    setPath(newPath);
    if (window.location.pathname !== newPath) {
      window.history.pushState({ path: newPath }, "", newPath);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  // Listen to browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const current = window.location.pathname;
      if (ROUTES[current]) {
        setPath(current);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Expose globally for components that can't receive navigate as prop
  // (also used by ErrorBoundary's "Back to Command Center" button)
  useEffect(() => {
    window.__sentinelNavigate = navigate;
    return () => { delete window.__sentinelNavigate; };
  }, [navigate]);

  // Sync tab title
  useEffect(() => {
    document.title = PAGE_TITLES[path] ?? "Sentinel AI";
  }, [path]);

  // Background reacts to verdict
  const handleVerdict = useCallback((verdict) => {
    if (verdictTimerRef.current) clearTimeout(verdictTimerRef.current);
    setActiveVerdict(verdict);
    setParticleMode(
      verdict === "CRITICAL" || verdict === "DANGEROUS" ? "explosion" :
        verdict === "SAFE" ? "implosion" :
          "idle"
    );
    verdictTimerRef.current = setTimeout(() => {
      setParticleMode("idle");
      setActiveVerdict(null);
    }, 6000);
  }, []);

  useEffect(() => () => {
    if (verdictTimerRef.current) clearTimeout(verdictTimerRef.current);
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen(v => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const nextTheme = useCallback(() => {
    const i = themes.findIndex((t) => t.id === themeId);
    setTheme(themes[(i + 1) % themes.length].id);
  }, [themes, themeId, setTheme]);

  // Global shortcuts
  useSentinelShortcuts({
    goHome: () => navigate("/"),
    openScanner: () => navigate("/scanner"),
    openForensics: () => navigate("/forensics"),
    openOSINT: () => navigate("/osint"),
    openHistory: () => navigate("/history"),
    toggleCopilot: () => setCopilotOpen((v) => !v),
    toggleTheme: nextTheme,
  });

  return (
    <div className="ns-app">
      <a href="#main" className="ns-skip">Skip to content</a>
      <Background key={`bg-${motionKey}`} mode={particleMode} verdictLevel={activeVerdict} path={path} />

      {/* Optional pointer effects, off unless chosen in Settings */}
      {pointerEffects && <CursorTrail />}
      {pointerEffects && <SmartCursor />}

      <TopBar
        activePath={path}
        compact={compact}
        onNavigate={navigate}
        onOpenSearch={() => setPaletteOpen(true)}
        onToggleCopilot={() => setCopilotOpen((v) => !v)}
      />

      <main id="main" tabIndex={-1} className="ns-main">
        {path !== "/" && <ToolRow activePath={path} onNavigate={navigate} />}
        {/* The key restarts the page fade, and each page brings its own Suspense. */}
        <div key={path} className="ns-page">
          <PageRenderer
            path={path}
            navigate={navigate}
            onOpenCopilot={() => setCopilotOpen(true)}
            onVerdict={handleVerdict}
          />
        </div>
      </main>

      {compact ? <PhoneTabs activePath={path} onNavigate={navigate} /> : <SourceStrip />}

      {/* AI Copilot — floats bottom-right */}
      <Suspense fallback={null}>
        <AICopilot
          key={`copilot-${motionKey}`}
          isOpen={copilotOpen}
          onToggle={() => setCopilotOpen((v) => !v)}
          onClose={() => setCopilotOpen(false)}
          currentPath={path}
        />
        <CommandPalette
          isOpen={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onNavigate={(p) => { navigate(p); setPaletteOpen(false); }}
          onAction={(action) => {
            if (action === "copilot") setCopilotOpen(v => !v);
            if (action === "theme") nextTheme();
          }}
        />
      </Suspense>
    </div>
  );
}

// ── Root ───────────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <ThemeProvider>
      <CursorProvider>
        <AppShell />
      </CursorProvider>
    </ThemeProvider>
  );
}
