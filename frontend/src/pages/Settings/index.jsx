// Settings: theme, how results open, motion, the server, and the data kept in this browser.

import { useCallback, useEffect, useState } from "react";
import VerdictHead from "../../components/Evidence/VerdictHead";
import PageLink from "../../components/Shell/PageLink";
import { ThemeGrid } from "../../components/Shell/ThemePicker";
import { useAnalystMode, useGridVisible, useParticlesEnabled, useReducedMotionPref, useScanHistory } from "../../hooks/useLocalStorage";
import { useSystemReducedMotion } from "../../hooks/useMotionReduced";
import { useSite } from "../../site";
import { BASE_URL, api } from "../../utils/api";
import "./settings.css";

function Switch({ label, desc, on, onChange, disabled }) {
    return (
        <label className="set-row">
            <span><b>{label}</b>{desc}</span>
            <input type="checkbox" role="switch" checked={Boolean(on)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        </label>
    );
}

export default function Settings({ onNavigate }) {
    const [effects, setEffects] = useParticlesEnabled();
    const [grid, setGrid] = useGridVisible();
    const [analyst, setAnalyst] = useAnalystMode();
    const [reduced, setReduced] = useReducedMotionPref();
    const system = useSystemReducedMotion();
    const first = useSite() === 1;
    const { history, clearHistory } = useScanHistory();
    const [server, setServer] = useState("asking");
    const [sure, setSure] = useState(false);

    const ask = useCallback(() => api.isBackendAlive().then((ok) => setServer(ok ? "online" : "no answer")), []);
    useEffect(() => { ask(); }, [ask]);

    return (
        <>
            <VerdictHead scale={false} title="Settings">
                <p>Saved in this browser. Changes apply at once.</p>
            </VerdictHead>
            <div className="ns-work">
                {first && (
                    <section>
                        <h2>Theme</h2>
                        <ThemeGrid />
                    </section>
                )}
                <div className="ns-two">
                    <section>
                        <h2>Reading and motion</h2>
                        <div className="set-rows">
                            <Switch label="Analyst mode" desc="Results open with their technical details already showing" on={analyst} onChange={setAnalyst} />
                            <Switch label="Reduce motion" desc={system ? "On, because your device asks for it" : "Nothing slides, fades or draws itself"} on={reduced || system} disabled={system} onChange={setReduced} />
                            {first && <Switch label="Background effects" desc="Moving particles and a pointer trail. Uses more battery" on={effects} onChange={setEffects} />}
                            {first && <Switch label="Hex grid" desc="An animated pattern behind the page" on={grid} onChange={setGrid} />}
                        </div>
                        {!first && <p className="ns-quiet look-hint">Dashboard 2 has one fixed look. Themes and background effects are in the <PageLink to="/settings" site={1} onNavigate={onNavigate} className="ns-link">settings of Dashboard 1</PageLink>.</p>}
                    </section>
                    <div>
                        <section>
                            <h2>Server</h2>
                            <dl className="ns-facts set-facts">
                                <div><dt>Status</dt><dd><span role="status">{server[0].toUpperCase() + server.slice(1)}</span></dd></div>
                                <div><dt>Address</dt><dd>{BASE_URL}</dd></div>
                            </dl>
                            <div className="set-actions"><button type="button" className="ns-btn" data-quiet="" disabled={server === "asking"} onClick={() => { setServer("asking"); ask(); }}>Check again</button></div>
                            <p className="ns-quiet look-hint">After a quiet time the server sleeps. The first answer can take about a minute.</p>
                        </section>
                        <section className="set-next">
                            <h2>Your checks</h2>
                            <p className="ns-quiet look-hint">{history.length === 0 ? "None are kept in this browser." : `${history.length} ${history.length === 1 ? "is" : "are"} kept in this browser only.`}</p>
                            {history.length > 0 && (sure ? (
                                <div className="set-actions" role="group" aria-label="Delete checks">
                                    <b>Delete {history.length === 1 ? "it" : `all ${history.length}`}? This cannot be undone.</b>
                                    <button type="button" className="ns-btn" onClick={() => { clearHistory(); setSure(false); }}>Delete</button>
                                    <button type="button" className="ns-link" onClick={() => setSure(false)}>Keep</button>
                                </div>
                            ) : (
                                <div className="set-actions">
                                    <PageLink to="/history" onNavigate={onNavigate} className="ns-link">Open Scan History</PageLink>
                                    <button type="button" className="ns-link" onClick={() => setSure(true)}>Delete all</button>
                                </div>
                            ))}
                        </section>
                    </div>
                </div>
                <p className="ns-quiet">Sentinel AI, built by Pranay Kumar Vonamala</p>
            </div>
        </>
    );
}
