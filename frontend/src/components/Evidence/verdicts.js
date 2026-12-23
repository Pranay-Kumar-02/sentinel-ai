// The words, shape and place of each verdict.

export const VERDICT = {
    SAFE: { word: "Safe", stop: "SAFE", tone: "var(--green)", d: "M-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0" },
    SUSPICIOUS: { word: "Suspicious", stop: "SUSPICIOUS", tone: "var(--amber)", d: "M0-9 10 8H-10Z" },
    DANGEROUS: { word: "Dangerous", stop: "DANGEROUS", tone: "var(--red)", d: "M0-10 10 0 0 10-10 0Z" },
    CRITICAL: { word: "Critical", stop: "DANGEROUS", tone: "var(--red)", d: "M0-10 10 0 0 10-10 0Z" },
    UNKNOWN: { word: "No verdict", stop: null, tone: "var(--text-sub)", d: "M-7-7H7V7H-7Z" },
};
