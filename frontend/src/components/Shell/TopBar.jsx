// The bar across the top: five modes, one field that takes anything, and alerts.
// The tools of the current mode sit in ToolRow, below it.

import { useEffect, useRef, useState } from "react";
import { Layers, MessageSquareText, MoreHorizontal, Search } from "lucide-react";
import { useDismiss } from "../../hooks/useDismiss";
import { useSite } from "../../site";
import { NAV_FOOTER, NAV_GROUPS, modeOf } from "../Sidebar/navigation";
import Alerts from "./Alerts";
import PageLink from "./PageLink";
import { ThemeMenu } from "./ThemePicker";
import "./shell.css";

export default function TopBar({ activePath, compact, onNavigate, onOpenSearch, onToggleCopilot }) {
    const [moreOpen, setMoreOpen] = useState(false);
    const moreRef = useDismiss(moreOpen, setMoreOpen);
    const mode = modeOf(activePath);
    const site = useSite();
    const other = site === 2 ? 1 : 2;
    const leaveMenu = (...to) => { setMoreOpen(false); onNavigate(...to); };

    return (
        <header className="ns-bar">
            <PageLink to="/" onNavigate={onNavigate} className="ns-brand" aria-label={site === 2 ? "Sentinel, go to Dashboard 2" : "Sentinel, go to the Command Center"}>
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
                    <path d="M3 6h13M3 20h9" stroke="var(--text-sub)" strokeWidth="2.2" strokeLinecap="round" />
                    <path d="M3 13h15" stroke="var(--text)" strokeWidth="2.2" strokeLinecap="round" />
                    <circle cx="21.5" cy="13" r="2.7" fill="var(--text)" />
                </svg>
                <span>Sentinel</span>
            </PageLink>

            {!compact && (
                <nav className="ns-modes" aria-label="Main">
                    {NAV_GROUPS.map((g) => (
                        <PageLink key={g.id} to={g.pages[0].path} onNavigate={onNavigate} aria-current={g === mode ? "true" : undefined}>{g.label}</PageLink>
                    ))}
                </nav>
            )}

            <div className="ns-bar-end">
            {!compact && activePath === "/" && (
                <nav className="ns-homes" aria-label="Dashboards">
                    {[1, 2].map((n) => (
                        <PageLink key={n} to="/" site={n} onNavigate={onNavigate} aria-label={`Dashboard ${n}`} title={`Dashboard ${n}`} aria-current={n === site ? "page" : undefined}>{n}</PageLink>
                    ))}
                </nav>
            )}
            <button type="button" className="ns-ask" onClick={onOpenSearch}>
                <Search size={17} aria-hidden="true" />
                <span>Investigate anything</span>
                <kbd>Ctrl K</kbd>
            </button>

            <div className="ns-actions">
                {!compact && (
                    <>
                        <button type="button" className="ns-icon" onClick={onToggleCopilot} aria-label="Copilot" title="Copilot (Ctrl+Shift+A)">
                            <MessageSquareText size={19} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        {site === 1 && <ThemeMenu />}
                    </>
                )}
                <Alerts onNavigate={onNavigate} />
                <div ref={moreRef} className="ns-pop-anchor">
                    <button type="button" className="ns-icon" aria-label="More" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
                        <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    {moreOpen && (
                        <nav className="ns-pop ns-more" aria-label="More">
                            <PageLink to="/" site={other} onNavigate={leaveMenu}><Layers size={17} strokeWidth={1.75} aria-hidden="true" />{`Dashboard ${other}`}</PageLink>
                            {NAV_FOOTER.map(({ path, label, icon: Icon }) => (
                                <PageLink key={path} to={path} aria-current={path === activePath ? "page" : undefined} onNavigate={leaveMenu}>
                                    <Icon size={17} strokeWidth={1.75} aria-hidden="true" />{label}
                                </PageLink>
                            ))}
                            {compact && (
                                <button type="button" onClick={() => { setMoreOpen(false); onToggleCopilot(); }}>
                                    <MessageSquareText size={17} strokeWidth={1.75} aria-hidden="true" />Copilot
                                </button>
                            )}
                        </nav>
                    )}
                </div>
            </div>
            </div>
        </header>
    );
}

/** The tools of the current mode. Modes with one page have no row. */
export function ToolRow({ activePath, onNavigate }) {
    const mode = modeOf(activePath);
    const row = useRef(null);
    // On a phone the row scrolls sideways: keep the current tool in sight.
    useEffect(() => {
        const el = row.current;
        const tab = el?.querySelector("[aria-current]");
        if (tab) el.scrollLeft = tab.offsetLeft - (el.clientWidth - tab.offsetWidth) / 2;
    }, [activePath]);
    if (!mode || mode.pages.length < 2) return null;
    return (
        <nav ref={row} className="ns-tools" aria-label={`${mode.label} tools`}>
            {mode.pages.map((p) => (
                <PageLink key={p.path} to={p.path} onNavigate={onNavigate} title={p.label} aria-current={p.path === activePath ? "page" : undefined}>{p.tab}</PageLink>
            ))}
        </nav>
    );
}
