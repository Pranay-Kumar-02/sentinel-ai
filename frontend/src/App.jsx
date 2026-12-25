// The app shell: the bar, one page at a time, and the Copilot and search on top.

import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import VerdictHead from "./components/Evidence/VerdictHead";
import "./components/Lookup/lookup.css";
import { objectOf } from "./components/Object3D/files";
import { PageObject } from "./components/Object3D/page";
import PageError from "./components/Shell/PageError";
import PageLink from "./components/Shell/PageLink";
import PhoneTabs from "./components/Shell/PhoneTabs";
import { modeOf } from "./components/Sidebar/navigation";
import SourceStrip from "./components/Shell/SourceStrip";
import TopBar, { ToolRow } from "./components/Shell/TopBar";
import { useIsMobile } from "./hooks/useIsMobile";
import { useSentinelShortcuts } from "./hooks/useKeyboard";
import { applyReducedMotion, useMotionReduced } from "./hooks/useMotionReduced";
import { motion, scrollPage } from "./motion/scroll";
import { ROUTES, titleOf } from "./routes";
import { GO } from "./utils/handoff";

const AICopilot = lazy(() => import("./components/AICopilot/AICopilot"));
const CommandPalette = lazy(() => import("./components/CommandPalette/CommandPalette"));

// For a while the home page was at /dashboard-2, then the whole site at /2. Those addresses still lead here.
// Shares arrive at /share, where only the phone app's worker answers; anyone else is taken to the check itself.
const readPath = () => window.location.pathname.replace(/^\/(2|dashboard-2)(?=\/|$)/, "").replace(/^\/share$/, "/easy") || "/";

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

export default function App() {
    const [path, setPath] = useState(readPath);
    useEffect(() => {
        const read = () => {
            const now = readPath();
            if (now !== window.location.pathname) window.history.replaceState(window.history.state, "", now + window.location.search + window.location.hash);
            setPath(now);
        };
        read();
        window.addEventListener("popstate", read);
        return () => window.removeEventListener("popstate", read);
    }, []);

    // Five modes and the search field need about 1000 px side by side.
    const compact = useIsMobile(1001);
    const reduced = useMotionReduced();
    useLayoutEffect(() => applyReducedMotion(reduced), [reduced]);
    // The smooth scroll arrives after the page and leaves when motion is turned off.
    useEffect(() => {
        if (reduced) return undefined;
        let stop, gone = false;
        import("./motion/clock").then((m) => { if (!gone) stop = m.startScroll(); }, () => {});
        return () => { gone = true; stop?.(); };
    }, [reduced]);

    const [copilot, setCopilot] = useState(false);
    const [palette, setPalette] = useState(false);
    // Once opened they stay mounted, so a conversation is kept while it is closed.
    const [used, setUsed] = useState({});
    if (copilot && !used.copilot) setUsed({ ...used, copilot: true });
    if (palette && !used.palette) setUsed({ ...used, palette: true });

    const navigate = useCallback((to, hash = "") => {
        if (!ROUTES[to]) return;
        const url = to + (hash && `#${hash}`);
        if (window.location.pathname + window.location.hash !== url) window.history.pushState({ path: to }, "", url);
        setPath(to);
        window.dispatchEvent(new PopStateEvent("popstate")); // an open page with its own addresses reads the new one
        scrollPage(0, { instant: true });
    }, []);
    useEffect(() => {
        const go = (e) => navigate(e.detail);
        window.addEventListener(GO, go);
        return () => window.removeEventListener(GO, go);
    }, [navigate]);
    const shown = useRef(path);
    const seam = useRef(null);
    useLayoutEffect(() => { if (shown.current !== path) motion.moves?.openSeam(seam.current); }, [path]);
    useEffect(() => {
        document.title = titleOf(path);
        // A link inside the old page is gone now, so the keyboard continues at the new page.
        if (shown.current !== path && document.activeElement === document.body) document.getElementById("main").focus({ preventScroll: true });
        shown.current = path;
    }, [path]);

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
    });

    const Page = ROUTES[path] ?? NotFound;
    return (
        <div className="ns-app" data-home={path === "/"} data-mode={modeOf(path)?.id}>
            <a href="#main" className="ns-skip" onClick={(e) => { e.preventDefault(); document.getElementById("main").focus(); }}>Skip to content</a>

            <TopBar activePath={path} compact={compact} onNavigate={navigate} onOpenSearch={() => setPalette(true)} onToggleCopilot={() => setCopilot((v) => !v)} />
            <main id="main" tabIndex={-1} className="ns-main">
                {path !== "/" && <ToolRow activePath={path} onNavigate={navigate} />}
                {/* The key gives each page a fresh start. */}
                <div key={path} className="ns-page">
                    <PageObject value={objectOf(path)}><PageError path={path} onNavigate={navigate}>
                        <Suspense fallback={<p role="status" className="ns-page-wait">Opening the page</p>}>
                            <Page onNavigate={navigate} onOpenCopilot={() => setCopilot(true)} />
                        </Suspense>
                    </PageError></PageObject>
                </div>
            </main>
            <div ref={seam} className="ns-seam" aria-hidden="true"><i /><i /><b /></div>
            {compact ? <PhoneTabs activePath={path} onNavigate={navigate} /> : <SourceStrip onNavigate={navigate} />}

            <Suspense fallback={null}>
                {used.copilot && <AICopilot isOpen={copilot} onToggle={() => setCopilot((v) => !v)} onClose={() => setCopilot(false)} onNavigate={navigate} />}
                {used.palette && (
                    <CommandPalette
                        isOpen={palette}
                        onClose={() => setPalette(false)}
                        onNavigate={(...to) => { navigate(...to); setPalette(false); }}
                        onAction={() => setCopilot((v) => !v)}
                    />
                )}
            </Suspense>
        </div>
    );
}
