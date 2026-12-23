// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Counter
// Shows a number with a short fade-in. It always shows the real value: counting
// up would put wrong numbers on screen for a second or two.
// ─────────────────────────────────────────────────────────────────────────────

import { motion } from "framer-motion";
import { useTheme } from "../../hooks/useTheme";

export default function Counter({
    value = 0,
    decimals = 0,
    prefix = "",
    suffix = "",
    color = null,
    fontSize = "2rem",
    fontFamily = "var(--font-accent)",
    fontWeight = 700,
    style = {},
}) {
    const { colors } = useTheme();
    const displayText = decimals > 0
        ? value.toFixed(decimals)
        : Math.round(value).toLocaleString();

    return (
        <motion.span
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{
                fontFamily,
                fontSize,
                fontWeight,
                color: color ?? colors.accent,
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1,
                display: "inline-block",
                ...style,
            }}
        >
            {prefix}{displayText}{suffix}
        </motion.span>
    );
}