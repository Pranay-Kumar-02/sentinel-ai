// Theme choice: a small menu in the top bar, and a full set of previews in Settings.

import { useState } from "react";
import { Check } from "lucide-react";
import { useThemeSwitcher } from "../../context/ThemeContext";
import { useDismiss } from "../../hooks/useDismiss";
import "./theme.css";

export function ThemeMenu() {
    const { themeId, themes, setTheme } = useThemeSwitcher();
    const [open, setOpen] = useState(false);
    const ref = useDismiss(open, setOpen);
    const current = themes.find((t) => t.id === themeId);
    return (
        <div ref={ref} className="ns-pop-anchor">
            <button type="button" className="ns-icon" aria-label={`Theme: ${current?.name ?? "default"}`} title="Theme" aria-expanded={open} onClick={() => setOpen(!open)}>
                <Room theme={current ?? themes[0]} small />
            </button>
            {open && (
                <div className="ns-pop ns-more theme-menu" role="group" aria-label="Theme">
                    {themes.map((t) => (
                        <button key={t.id} type="button" aria-pressed={t.id === themeId} onClick={() => { setTheme(t.id); setOpen(false); }}>
                            <Room theme={t} small />{t.name}{t.id === themeId && <Check size={15} aria-hidden="true" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/** The app in miniature: the room, the horizon and one lit sheet, in the theme's own colours. */
function Room({ theme, small = false }) {
    if (small) {
        return (
            <svg className="theme-room" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="9" fill={theme.bg} stroke="var(--control)" />
                <path d="M10 1a9 9 0 0 1 0 18z" fill={theme.lit} />
                <circle cx="6.2" cy="10" r="2" fill={theme.accent} />
            </svg>
        );
    }
    return (
        <svg className="theme-room" viewBox="0 0 240 132" aria-hidden="true">
            <rect width="240" height="132" fill={theme.bg} />
            <path d="M0 62Q140 34 240 48V132H0Z" fill={theme.bgCard} />
            <path d="M0 62Q140 34 240 48" fill="none" stroke={theme.control} />
            <path d="M14 18h78M14 29h52" stroke={theme.text} strokeWidth="6" />
            <rect x="14" y="70" width="118" height="50" fill={theme.lit} />
            <path d="M24 82h84M24 93h60M24 104h72" stroke={theme.onLitSub} strokeWidth="3" />
            <path d="M84 96h48q16 0 16-13h12" fill="none" stroke={theme.accent} strokeWidth="2" />
            <circle cx="166" cy="83" r="5.5" fill="none" stroke={theme.accent} strokeWidth="2" />
            <path d="M180 80h44M180 90h32" stroke={theme.textSub} strokeWidth="3" />
        </svg>
    );
}

export function ThemeGrid() {
    const { themeId, themes, setTheme } = useThemeSwitcher();
    return (
        <div className="theme-grid" role="group" aria-label="Theme">
            {themes.map((t) => (
                <button key={t.id} type="button" aria-pressed={t.id === themeId} onClick={() => setTheme(t.id)}>
                    <Room theme={t} />
                    <span>{t.name}{t.id === themeId && <Check size={16} aria-hidden="true" />}</span>
                </button>
            ))}
        </div>
    );
}
