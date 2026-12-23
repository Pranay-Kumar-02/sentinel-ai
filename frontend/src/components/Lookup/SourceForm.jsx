// The lit sheet where something is handed over: a line, a text or files.

import { useId, useRef, useState } from "react";
import "./lookup.css";

/**
 * tabs: [{ id, label }] when there is more than one way in.
 * mode: "line", "text" or "files". picks: [{ label, accept, multiple, folder }], each gives its files to onFiles.
 */
export default function SourceForm({ tabs, tab, onTab, mode = "text", label, value = "", onChange, onSubmit, onFiles, picks = [], placeholder, button, rows = 8, maxLength, error, hint, sample, children }) {
    const id = useId();
    const pickers = useRef([]);
    const [over, setOver] = useState(false);
    const files = mode === "files";
    const Field = mode === "line" ? "input" : "textarea";
    const drop = onFiles && {
        "data-over": over,
        onDragOver: (e) => { e.preventDefault(); setOver(true); },
        onDragLeave: () => setOver(false),
        onDrop: (e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); },
    };
    const go = (e) => { e?.preventDefault(); if (value.trim()) onSubmit(value.trim()); };
    return (
        <div>
            {error && <div className="look-error" role="alert"><h2>The check did not finish</h2><p>{error}.{value && !files ? " What you typed is still here." : ""}</p></div>}
            <form className="ns-lit look-source" noValidate onSubmit={go} {...drop}>
                {tabs && <div className="look-tabs" role="group" aria-label="Where it is">{tabs.map((t) => <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => onTab(t.id)}>{t.label}</button>)}</div>}
                {!files && <label className="ns-cap" htmlFor={id}>{label}</label>}
                {files ? <p className="look-drop">{label}</p> : (
                    <Field
                        id={id} value={value} rows={mode === "line" ? undefined : rows} maxLength={maxLength} placeholder={placeholder} spellCheck={false} autoComplete="off" autoCapitalize="none"
                        aria-describedby={hint ? `${id}-hint` : undefined}
                        onChange={(e) => onChange(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(e); }}
                    />
                )}
                {children}
                <div className="look-go">
                    {sample && <button type="button" className="ns-link look-sample" onClick={sample.onClick}>{sample.label}</button>}
                    {picks.map((p, i) => (
                        <span key={p.label}>
                            <button type="button" className={files ? "ns-btn" : "ns-link look-pick"} onClick={() => pickers.current[i].click()}>{p.label}</button>
                            <input ref={(el) => { pickers.current[i] = el; }} type="file" hidden aria-label={p.label} accept={p.accept} multiple={p.multiple || p.folder} webkitdirectory={p.folder ? "" : undefined} onChange={(e) => { const list = [...e.target.files]; e.target.value = ""; if (list.length) onFiles(list); }} />
                        </span>
                    ))}
                    {!files && <button type="submit" className="ns-btn" disabled={!value.trim()}>{button}</button>}
                </div>
            </form>
            {hint && <p id={`${id}-hint`} className="ns-quiet look-hint">{hint}</p>}
        </div>
    );
}
