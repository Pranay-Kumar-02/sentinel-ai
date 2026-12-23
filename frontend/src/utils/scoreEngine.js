// Sentinel Score: one calculation shared by the Sentinel Score page and the
// Personal Dashboard. Every point comes from activity stored in this browser.
// There is no score until there are enough scans to base one on.

export const MIN_SCANS_FOR_SCORE = 3;

const DAY = 86_400_000;
const FLAGS = {
    cve: "sentinel_cve_checked",
    typosquat: "sentinel_typosquat_checked",
    qr: "sentinel_qr_scanned",
};

/** Remember that a check finished, so the score can count it. */
export function markCheckUsed(name) {
    try {
        if (FLAGS[name]) localStorage.setItem(FLAGS[name], "true");
    } catch {
        // Storage can be blocked; the check itself still worked.
    }
}

export function readScoreData() {
    let history = [];
    const flag = (key) => {
        try { return localStorage.getItem(key) === "true"; } catch { return false; }
    };
    try {
        const parsed = JSON.parse(localStorage.getItem("sentinel_scan_history") ?? "[]");
        if (Array.isArray(parsed)) history = parsed.filter(Boolean);
    } catch {
        // Unreadable history counts as no history.
    }
    return {
        history,
        hasCVECheck: flag(FLAGS.cve),
        hasTyposquat: flag(FLAGS.typosquat),
        hasQRScan: flag(FLAGS.qr),
    };
}

/** Whole days since the newest scan, or null when no scan has a usable date. */
export function daysSinceLastScan(history, now = Date.now()) {
    const times = history.map((h) => new Date(h.timestamp).getTime()).filter(Number.isFinite);
    if (times.length === 0) return null;
    return Math.max(0, Math.floor((now - Math.max(...times)) / DAY));
}

function gradeFor(score) {
    if (score >= 90) return { label: "A+", color: "green", desc: "Excellent scan results and checking habits" };
    if (score >= 80) return { label: "A", color: "green", desc: "Strong scan results and checking habits" };
    if (score >= 70) return { label: "B", color: "teal", desc: "Good, with room to improve" };
    if (score >= 60) return { label: "C", color: "amber", desc: "Fair. See the recommendations" };
    if (score >= 40) return { label: "D", color: "orange", desc: "Several risky results in your scans" };
    return { label: "F", color: "red", desc: "Many risky results in your scans" };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * { ready, score, grade, factors, stats }. When `ready` is false there is not
 * enough activity: score and grade are null and no factors are listed.
 */
export function calculateScore(data, now = Date.now()) {
    const { history, hasCVECheck, hasTyposquat, hasQRScan } = data;
    const verdicts = history.map((h) => String(h.verdict ?? "").toUpperCase());
    const count = (...names) => verdicts.filter((v) => names.includes(v)).length;
    const days = daysSinceLastScan(history, now);

    const stats = {
        totalScans: history.length,
        criticalFound: count("CRITICAL"),
        dangerousFound: count("DANGEROUS"),
        suspiciousFound: count("SUSPICIOUS"),
        safeFound: count("SAFE", "CLEAN"),
        daysSinceScan: days,
    };

    if (history.length < MIN_SCANS_FOR_SCORE) {
        return { ready: false, score: null, grade: null, factors: [], stats };
    }

    let score = 100;
    const factors = [];
    const add = (points, label, desc, action, path) => {
        score += points;
        factors.push({ type: points > 0 ? "positive" : "negative", label, points, desc, action, path });
    };

    const recent = history.filter((h) => now - new Date(h.timestamp).getTime() < 28 * DAY);
    const recentVerdicts = recent.map((h) => String(h.verdict ?? "").toUpperCase());

    if (days !== null && days <= 7) add(5, "Active this week", "You ran a scan in the last 7 days");
    if (recent.length >= 10) add(5, "Regular scanning habit", `${recent.length} scans in the last 4 weeks`);
    if (recentVerdicts.length >= 3 && recentVerdicts.every((v) => v === "SAFE" || v === "CLEAN")) {
        add(10, "All recent scans clean", `${recentVerdicts.length} recent scans found no threat`);
    }
    if (hasCVECheck) add(5, "Vulnerability check used", "You searched CVE Pulse in this browser");
    if (hasTyposquat) add(5, "Look-alike domain check used", "You searched for look-alike domains");
    if (hasQRScan) add(5, "QR check used", "You checked a QR code with QR Safe Scanner");

    const { criticalFound, dangerousFound, suspiciousFound } = stats;
    if (criticalFound) {
        add(-Math.min(criticalFound * 15, 30), "Critical threats encountered",
            `${plural(criticalFound, "critical result")} in your scan history`,
            "Review your scan history and avoid the sources of critical threats", "/history");
    }
    if (dangerousFound) {
        add(-Math.min(dangerousFound * 10, 20), "Dangerous threats encountered",
            `${plural(dangerousFound, "dangerous result")} in your scan history`,
            "Avoid the senders and sites behind your dangerous results", "/history");
    }
    if (suspiciousFound) {
        add(-Math.min(suspiciousFound * 5, 15), "Suspicious content found",
            `${plural(suspiciousFound, "suspicious result")} in your scan history`,
            "Check suspicious senders through a contact you already trust", "/history");
    }

    if (days !== null && days > 30) {
        add(-10, "No scans for 30+ days", `Your last scan was ${days} days ago`, "Scan the next message or link you are unsure about", "/scanner");
    } else if (days !== null && days > 7) {
        add(-5, "No scans this week", `Your last scan was ${days} days ago`, "Scan the next message or link you are unsure about", "/scanner");
    }
    if (!hasCVECheck) {
        add(-5, "No vulnerability check yet", "CVE Pulse has not been used in this browser yet",
            "Search CVE Pulse for software you use", "/cve");
    }
    if (!hasTyposquat) {
        add(-5, "No look-alike domain check yet", "Not used in this browser yet",
            "Look for domains that imitate yours", "/typosquat");
    }

    score = Math.max(0, Math.min(100, score));
    return { ready: true, score, grade: gradeFor(score), factors, stats };
}
