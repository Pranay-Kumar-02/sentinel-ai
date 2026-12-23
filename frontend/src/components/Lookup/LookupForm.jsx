// One line to look up, on the lit surface.

import { useId } from "react";
import "./lookup.css";

export default function LookupForm({ label, value, onChange, onSubmit, placeholder, button, error, hint, type = "text", children }) {
    const id = useId();
    return (
        <div>
            {error && (
                <div className="look-error" role="alert">
                    <h2>The check did not finish</h2>
                    <p>{error}. What you typed is still here.</p>
                </div>
            )}
            <form className="ns-lit look-form" noValidate onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(value.trim()); }}>
                <label className="ns-cap" htmlFor={id}>{label}</label>
                <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={hint ? `${id}-hint` : undefined} />
                <div className="look-go">
                    {children}
                    <button type="submit" className="ns-btn" disabled={!value.trim()}>{button}</button>
                </div>
            </form>
            {hint && <p id={`${id}-hint`} className="ns-quiet look-hint">{hint}</p>}
        </div>
    );
}
