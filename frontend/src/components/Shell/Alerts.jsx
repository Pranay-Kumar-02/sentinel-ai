// Alerts: risky results, failed scans, a lost server or feed, and new reports
// from the live feed. Every line comes from a real event and keeps its time.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { useBackendHealth } from "../../hooks/useBackendHealth";
import { useDismiss } from "../../hooks/useDismiss";
import { STORAGE_KEYS } from "../../hooks/useLocalStorage";
import { useThreatFeed } from "../../hooks/useThreatFeed";
import { timeAgo } from "../../utils/helpers";

const NOTIF_READ_KEY = "sentinel_notif_last_read";

// Risky results from the scan history kept in this browser.
function getScanNotifications() {
    try {
        const history = JSON.parse(localStorage.getItem("sentinel_scan_history") ?? "[]");
        return history
            .filter((h) => {
                const v = (h.verdict ?? "").toUpperCase();
                return v === "CRITICAL" || v === "DANGEROUS";
            })
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, 3)
            .map((h) => {
                const v = (h.verdict ?? "").toUpperCase();
                return {
                    id: `scan-${h.timestamp}-${h.input ?? h.scanType ?? ""}`,
                    text: `${v === "CRITICAL" ? "Critical" : "Dangerous"} threat found in your ${h.scanType ?? "scan"}`,
                    timestamp: h.timestamp,
                    tone: "red",
                    source: "Your scan history",
                    linkPath: "/history",
                };
            });
    } catch {
        return [];
    }
}

function getLastReadTime() {
    return localStorage.getItem(NOTIF_READ_KEY);
}
function setLastReadNow() {
    const now = new Date().toISOString();
    localStorage.setItem(NOTIF_READ_KEY, now);
    return now;
}

export default function Alerts({ onNavigate }) {
    const [notifOpen, setNotifOpen] = useState(false);
    const notifRef = useDismiss(notifOpen, setNotifOpen);
    const [scanNotifs, setScanNotifs] = useState(() => getScanNotifications());
    const [scanErrors, setScanErrors] = useState([]); // transient, in-memory — cleared on reload
    const [lastRead, setLastRead] = useState(() => getLastReadTime());

    const { alive: backendAlive, lastChecked: backendCheckedAt } = useBackendHealth();

    // Real global threats — same live feed used elsewhere in the app.
    // Longer interval here (60s) since a notification bell doesn't need
    // the same real-time granularity as the dedicated feed pages.
    const { feed, error: feedError, isConnected: feedConnected } = useThreatFeed({ maxItems: 5, intervalMs: 60_000, pauseOnBlur: true });

    // Instant, event-driven — no polling. useAnalysis() dispatches these
    // the moment a scan actually completes (critical/dangerous verdict) or
    // fails, anywhere in the app, on any page. This replaces the earlier
    // 5-second localStorage poll entirely.
    useEffect(() => {
        function onThreatDetected() {
            setScanNotifs(getScanNotifications());
        }
        function onScanError(e) {
            setScanErrors((prev) => [
                {
                    id: `error-${e.detail.timestamp}`,
                    text: `Scan failed: ${e.detail.message}`,
                    timestamp: e.detail.timestamp,
                    tone: "red",
                    source: "Scan error",
                    linkPath: null,
                },
                ...prev,
            ].slice(0, 3));
        }
        window.addEventListener("sentinel:threat-detected", onThreatDetected);
        window.addEventListener("sentinel:scan-error", onScanError);
        return () => {
            window.removeEventListener("sentinel:threat-detected", onThreatDetected);
            window.removeEventListener("sentinel:scan-error", onScanError);
        };
    }, []);

    // Reports of a running incident that are due soon. The rules load only when there is one.
    const [due, setDue] = useState([]);
    useEffect(() => {
        let gone = false;
        const look = () => {
            const text = localStorage.getItem(STORAGE_KEYS.INCIDENT);
            (text ? import("../../utils/incidentClock").then((m) => m.incidentAlerts(text)) : Promise.resolve([])).then((list) => { if (!gone) setDue(list); }, () => {});
        };
        look();
        const id = setInterval(look, 60_000);
        window.addEventListener("sentinel:local-storage", look);
        return () => { gone = true; clearInterval(id); window.removeEventListener("sentinel:local-storage", look); };
    }, []);

    const globalNotifs = useMemo(
        () =>
            feed.slice(0, 2).map((item) => ({
                id: `feed-${item.id}`,
                text: `${item.type} reported at ${item.domain ?? item.ioc ?? "unknown host"}`,
                timestamp: item.timestamp,
                tone: item.severity === "CRITICAL" ? "red" : "amber",
                source: "Live threat feed",
                linkPath: "/intelligence",
            })),
        [feed]
    );

    // Real system-status alerts — backend down, or the live feed itself
    // unreachable. Timestamped to when we actually last checked, not
    // fabricated.
    const systemNotifs = useMemo(() => {
        const items = [];
        if (backendAlive === false && backendCheckedAt) {
            items.push({
                id: "system-backend",
                text: "The Sentinel server is offline. Scans and live data will not work until it is back.",
                timestamp: new Date(backendCheckedAt).toISOString(),
                tone: "red",
                source: "System status",
                linkPath: null,
            });
        }
        if (!feedConnected && feedError) {
            items.push({
                id: "system-feed",
                text: `Live threat feed unreachable: ${feedError}`,
                timestamp: new Date().toISOString(),
                tone: "amber",
                source: "System status",
                linkPath: "/intelligence",
            });
        }
        return items;
    }, [backendAlive, backendCheckedAt, feedConnected, feedError]);

    const allNotifs = useMemo(() => {
        const rest = [...scanErrors, ...systemNotifs, ...scanNotifs, ...globalNotifs].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        return [...due, ...rest].slice(0, 6); // a deadline is never pushed out by newer items
    }, [due, scanErrors, systemNotifs, scanNotifs, globalNotifs]);

    const unreadCount = useMemo(() => {
        if (!lastRead) return allNotifs.length;
        return allNotifs.filter((n) => new Date(n.timestamp) > new Date(lastRead)).length;
    }, [allNotifs, lastRead]);

    const handleMarkAllRead = useCallback(() => {
        setLastRead(setLastReadNow());
    }, []);

    return (
        <div ref={notifRef} className="ns-pop-anchor">
            <button
                type="button"
                className="ns-icon"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label={unreadCount > 0 ? `Alerts, ${unreadCount} unread` : "Alerts"}
                aria-expanded={notifOpen}
            >
                <Bell size={19} strokeWidth={1.75} aria-hidden="true" />
                {unreadCount > 0 && <span className="ns-unread" aria-hidden="true">{unreadCount}</span>}
            </button>
            {notifOpen && (
                <section className="ns-pop ns-alerts" aria-label="Alerts">
                    <div className="ns-alerts-head">
                        <h2>Alerts</h2>
                        <button type="button" className="ns-link" onClick={handleMarkAllRead} disabled={unreadCount === 0}>Mark all read</button>
                    </div>
                    {allNotifs.length === 0 ? (
                        <p>No alerts. Risky scan results, feed items and system problems appear here.</p>
                    ) : (
                        <ul>
                            {allNotifs.map((n) => {
                                const unread = !lastRead || new Date(n.timestamp) > new Date(lastRead);
                                const words = (
                                    <>
                                        <i className="ns-diamond" data-tone={n.tone} aria-hidden="true" />
                                        <span>
                                            <span className="ns-alert-text" data-unread={unread}>{n.text}</span>
                                            <small>{n.source}, {n.note ?? timeAgo(n.timestamp)}</small>
                                        </span>
                                    </>
                                );
                                return (
                                    <li key={n.id}>
                                        {n.linkPath
                                            ? <button type="button" onClick={() => { setNotifOpen(false); onNavigate(n.linkPath); }}>{words}</button>
                                            : <div>{words}</div>}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            )}
        </div>
    );
}
