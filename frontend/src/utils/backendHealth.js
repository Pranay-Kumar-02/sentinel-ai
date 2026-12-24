// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — Backend health singleton
// A single shared poller for /health, so Sidebar and TopBar (and anything
// else that cares) don't each run their own independent 30s interval
// hitting the same endpoint. First subscriber starts the poll; every
// subscriber gets the same live state.
//
// FIX: previously hardcoded to http://127.0.0.1:8000/health — on a deployed
// site, "localhost" means the VISITOR'S own computer, not your Render
// backend, so this always showed "Offline" for every real user no matter
// how correctly the backend was actually running. Now uses VITE_API_URL,
// matching the exact same pattern api.js already uses correctly.
// ─────────────────────────────────────────────────────────────────────────────

const API_BASE = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

// A slow answer is not a missing server: a busy or just woken one can need many seconds.
// So it gets time, is asked again soon after a failure, and is called offline only
// after several failures in a row. Until then the last known state stays.
const PATIENCE = 15_000, FAILURES = 3, SOON = 2_000, DOWN = 10_000, CALM = 30_000;

const listeners = new Set();
let state = { alive: null, lastChecked: null };
let run = null; // the poll in progress: { timer }
let failures = 0;

async function check(mine) {
    let ok;
    try {
        ok = (await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(PATIENCE) })).ok;
    } catch {
        ok = false;
    }
    if (run !== mine) return; // stopped, or started anew, while waiting
    failures = ok ? 0 : failures + 1;
    if (ok || failures >= FAILURES) {
        state = { alive: ok, lastChecked: Date.now() };
        listeners.forEach((fn) => fn(state));
    }
    mine.timer = setTimeout(() => check(mine), ok ? CALM : failures < FAILURES ? SOON : DOWN);
}

export function subscribeBackendHealth(callback) {
    listeners.add(callback);
    callback(state); // hand back whatever we already know immediately
    if (!run) {
        run = {};
        failures = 0;
        check(run);
    }
    return () => {
        listeners.delete(callback);
        // If nobody's listening anymore, stop polling.
        if (listeners.size === 0 && run) {
            clearTimeout(run.timer);
            run = null;
        }
    };
}

export function getBackendHealthSnapshot() {
    return state;
}
