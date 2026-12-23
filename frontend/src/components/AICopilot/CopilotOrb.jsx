// The button that opens and closes AI Copilot.

import { MessageSquareText, X } from "lucide-react";
import { useTheme } from "../../hooks/useTheme";

export default function CopilotOrb({ isOpen, onClick }) {
    const { colors } = useTheme();
    const Icon = isOpen ? X : MessageSquareText;
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={isOpen ? "Close AI Copilot" : "Open AI Copilot"}
            title={`${isOpen ? "Close" : "Ask"} AI Copilot (Ctrl+Shift+A)`}
            style={{
                width: 48, height: 48, borderRadius: 10, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: colors.bgSurface, color: colors.accent, border: `1px solid ${colors.control}`,
                boxShadow: "0 6px 20px rgba(0,0,0,0.3)",
            }}
        >
            <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
        </button>
    );
}
