// The app shell: the bar, one page at a time, and the Copilot and search on top.

import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import NebulaSky from "./components/Background/NebulaSky";
import VerdictHead from "./components/Evidence/VerdictHead";
import "./components/Lookup/lookup.css";
import { objectOf } from "./components/Object3D/files";
import { PageObject } from "./components/Object3D/page";
import PageError from "./components/Shell/PageError";
import PageLink from "./components/Shell/PageLink";
import PhoneTabs from "./components/Shell/PhoneTabs";
import SourceStrip from "./components/Shell/SourceStrip";
import TopBar, { ToolRow } from "./components/Shell/TopBar";
import { ThemeProvider, useThemeSwitcher } from "./context/ThemeContext";
import { useIsMobile } from "./hooks/useIsMobile";
import { useSentinelShortcuts } from "./hooks/useKeyboard";
import { useGridVisible, useParticlesEnabled } from "./hooks/useLocalStorage";
import { applyReducedMotion, useMotionReduced } from "./hooks/useMotionReduced";
import { ROUTES, titleOf } from "./routes";

const AICopilot = lazy(() => import("./components/AICopilot/AICopilot"));
const CommandPalette = lazy(() => import("./components/CommandPalette/CommandPalette"));
const Effects = lazy(() => import("./components/Effects"));

function NotFound({ onNavigate }) {
    return (
        <VerdictHead scale={false} title="There is no page here">
            <p>The address may be old or mistyped.</p>
            <div className="look-again">
                <PageLink to="/" onNavigate={onNavigate} className="ns-btn">Command Center</PageLink>
                <PageLink to="/workspace" onNavigate={onNavigate} className="ns-btn" data-quiet="">All tools</PageLink>
            </div>
        </VerdictHead>
    );
}

function AppShell() {
    const { themeId, themes, setTheme } = useThemeSwitcher();
    // Five modes and the search field need about 1000 px side by side.
    const compact = useIsMobile(1001);
    const reduced = useMotionReduced();
    useLayoutEffect(() => applyReducedMotion(reduced), [reduced]);
    const [effectsOn] = useParticlesEnabled();
    const [gridOn] = useGridVisible();

    const [path, setPath] = useState(window.location.pathname);
    const [copilot, setCopilot] = useState(false);
    const [palette, setPalette] = useState(false);
    // Once opened they stay mounted, so a conversation is kept while it is closed.
    const [used, setUsed] = useState({});
    if (copilot && !used.copilot) setUsed({ ...used, copilot: true });
    if (palette && !used.palette) setUsed({ ...used, palette: true });

    // The optional background reacts to a verdict for a few seconds.
    const [verdict, setVerdict] = useState(null);
    const timer = useRef(null);
    const onVerdict = useCallback((v) => {
        clearTimeout(timer.current);
        setVerdict(v);
        timer.current = setTimeout(() => setVerdict(null), 6000);
    }, []);
    useEffect(() => () => clearTimeout(timer.current), []);

    const navigate = useCallback((to, hash = "") => {
        if (!ROUTES[to]) return;
        const url = hash ? `${to}#${hash}` : to;
        if (window.location.pathname + window.location.hash !== url) window.history.pushState({ path: to }, "", url);
        setPath(to);
        window.dispatchEvent(new PopStateEvent("popstate")); // an open page with its own addresses reads the new one
        window.scrollTo({ top: 0, behavior: "instant" });
    }, []);
    useEffect(() => {
        const back = () => setPath(window.location.pathname);
        window.addEventListener("popstate", back);
        return () => window.removeEventListener("popstate", back);
    }, []);
    const shown = useRef(path);
    useEffect(() => {
        document.title = titleOf(path);
        // A link inside the old page is gone now, so the keyboard continues at the new page.
        if (shown.current !== path && document.activeElement === document.body) document.getElementById("main").focus({ preventScroll: true });
        shown.current = path;
    }, [path]);

    const nextTheme = useCallback(() => {
        const i = themes.findIndex((t) => t.id === themeId);
        setTheme(themes[(i + 1) % themes.length].id);
    }, [themes, themeId, setTheme]);

    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setPalette((v) => !v);
            }
            // The Copilot takes this shortcut over once it is loaded.
            if (!used.copilot && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
                e.preventDefault();
                setCopilot(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [used.copilot]);
    useSentinelShortcuts({
        goHome: () => navigate("/"),
        openScanner: () => navigate("/scanner"),
        openForensics: () => navigate("/forensics"),
        openOSINT: () => navigate("/osint"),
        openHistory: () => navigate("/history"),
        toggleTheme: nextTheme,
    });

    const Page = ROUTES[path] ?? NotFound;
    const still = !effectsOn && !gridOn;
    const mode = { CRITICAL: "explosion", DANGEROUS: "explosion", SAFE: "implosion" }[verdict] ?? "idle";
    return (
        <div className="ns-app" data-look={path === "/dashboard-2" ? "dusk" : undefined}>
            <a href="#main" className="ns-skip" onClick={(e) => { e.preventDefault(); document.getElementById("main").focus(); }}>Skip to content</a>
            <div aria-hidden="true" className="sky" data-theme={themeId} data-page={path === "/" ? "overview" : "work"}>{still && themeId === "nebula" && <NebulaSky />}</div>
            {!still && <Suspense fallback={null}><Effects pointer={effectsOn} reduced={reduced} mode={mode} verdictLevel={verdict} path={path} /></Suspense>}

            <TopBar activePath={path} compact={compact} onNavigate={navigate} onOpenSearch={() => setPalette(true)} onToggleCopilot={() => setCopilot((v) => !v)} />
            <main id="main" tabIndex={-1} className="ns-main">
                {path !== "/" && <ToolRow activePath={path} onNavigate={navigate} />}
                {/* The key restarts the page fade. */}
                <div key={path} className="ns-page">
                    <PageObject value={objectOf(path)}><PageError path={path} onNavigate={navigate}>
                        <Suspense fallback={<p role="status" className="ns-page-wait">Opening the page</p>}>
                            <Page onNavigate={navigate} onOpenCopilot={() => setCopilot(true)} onVerdict={onVerdict} />
                        </Suspense>
                    </PageError></PageObject>
                </div>
            </main>
            {compact ? <PhoneTabs activePath={path} onNavigate={navigate} /> : <SourceStrip />}

            <Suspense fallback={null}>
                {used.copilot && <AICopilot isOpen={copilot} onToggle={() => setCopilot((v) => !v)} onClose={() => setCopilot(false)} onNavigate={navigate} />}
                {used.palette && (
                    <CommandPalette
                        isOpen={palette}
                        onClose={() => setPalette(false)}
                        onNavigate={(p) => { navigate(p); setPalette(false); }}
                        onAction={(action) => {
                            if (action === "copilot") setCopilot((v) => !v);
                            if (action === "theme") nextTheme();
                        }}
                    />
                )}
            </Suspense>
        </div>
    );
}

export default function App() {
    return (
        <ThemeProvider>
            <AppShell />
        </ThemeProvider>
    );
}
