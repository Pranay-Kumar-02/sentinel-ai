// ─────────────────────────────────────────────────────────────────────────────
// SENTINEL AI — useAnalysis hook
// Manages the full threat scan lifecycle:
//   input → loading → terminal log → result → history
//
// Usage:
//   const { analyze, result, isLoading, logs, reset } = useAnalysis()
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useCallback, useRef } from "react";
import { noteScan } from "../utils/sources";
import { useScanHistory } from "./useLocalStorage";

// ── API base ──────────────────────────────────────────────────────────────────

const API_BASE = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

// ── Scan types ────────────────────────────────────────────────────────────────

export const SCAN_TYPES = {
    MESSAGE: "message",
    URL: "url",
    EMAIL: "email",
    SCREENSHOT: "screenshot",
    QR: "qr",
    PDF: "pdf",
    DOCX: "docx",
    DOMAIN: "domain",
};

export const FILE_TYPES = [SCAN_TYPES.SCREENSHOT, SCAN_TYPES.QR, SCAN_TYPES.PDF, SCAN_TYPES.DOCX];

// ── Analysis states ───────────────────────────────────────────────────────────

export const ANALYSIS_STATE = {
    IDLE: "idle",
    LOADING: "loading",
    SUCCESS: "success",
    ERROR: "error",
};

// ── Terminal log helpers ──────────────────────────────────────────────────────

function makeLog(text, type = "info") {
    return {
        id: Math.random().toString(36).slice(2),
        text,
        type,       // "info" | "success" | "warn" | "error" | "data"
        timestamp: new Date().toISOString(),
    };
}

// What each scan type asks the server for. Shown while waiting.
const ROUTE = {
    [SCAN_TYPES.SCREENSHOT]: "file check",
    [SCAN_TYPES.PDF]: "file check",
    [SCAN_TYPES.DOCX]: "file check",
    [SCAN_TYPES.QR]: "file check",
    [SCAN_TYPES.EMAIL]: "email header check",
    [SCAN_TYPES.URL]: "public records check",
    [SCAN_TYPES.DOMAIN]: "public records check",
};

/** The server's own reason, such as "Unsupported file type", when it gives one. */
async function refusal(res) {
    const body = await res.json().catch(() => null);
    const reason = typeof body?.detail === "string" ? body.detail.replace(/\.$/, "") : null;
    return new Error(reason ?? `The server answered with error ${res.status}`);
}

// ── Main Hook ─────────────────────────────────────────────────────────────────

/**
 * @returns {{
 *   analyze:        (input: string|File, scanType: string, opts?: object) => Promise<void>
 *   result:         object|null
 *   state:          'idle'|'loading'|'success'|'error'
 *   isLoading:      boolean
 *   isSuccess:      boolean
 *   isError:        boolean
 *   error:          string|null
 *   logs:           object[]
 *   startedAt:      number|null   when the scan was sent
 *   scanType:       string
 *   input:          string
 *   reset:          () => void
 *   cancelScan:     () => void
 * }}
 */
export function useAnalysis(firstType = SCAN_TYPES.MESSAGE) {
    const [state, setState] = useState(ANALYSIS_STATE.IDLE);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [logs, setLogs] = useState([]);
    const [startedAt, setStartedAt] = useState(null);
    const [scanType, setScanType] = useState(firstType);
    const [input, setInput] = useState("");

    const abortRef = useRef(null);

    const { addScan } = useScanHistory();

    // ── Add a single log line ───────────────────────────────────
    const addLog = useCallback((text, type = "info") => {
        setLogs((prev) => [...prev, makeLog(text, type)]);
    }, []);

    // ── Main analyze function ───────────────────────────────────
    const analyze = useCallback(
        async (inputData, type = SCAN_TYPES.MESSAGE, opts = {}) => {
            const { runOsint = true } = opts;

            // Cancel any in-flight request
            if (abortRef.current) abortRef.current.abort();
            abortRef.current = new AbortController();

            setScanType(type);
            setInput(typeof inputData === "string" ? inputData : inputData?.name ?? "");
            setState(ANALYSIS_STATE.LOADING);
            setResult(null);
            setError(null);
            setLogs([]);

            // The log holds only things that happened: sent, answered, failed.
            const sentAt = Date.now();
            setStartedAt(sentAt);
            addLog(`Sent to the server for a ${ROUTE[type] ?? "full message check"}. Waiting for the answer.`);

            try {
                let data;

                // ── File-based scans ────────────────────────────
                if (FILE_TYPES.includes(type)) {
                    const form = new FormData();
                    form.append("file", inputData);
                    form.append("scan_type", type);

                    const res = await fetch(`${API_BASE}/forensics/upload`, {
                        method: "POST",
                        body: form,
                        signal: abortRef.current.signal,
                    });

                    if (!res.ok) throw await refusal(res);
                    data = await res.json();

                } else if (type === SCAN_TYPES.EMAIL) {
                    // ── Email header analysis ───────────────────
                    const res = await fetch(`${API_BASE}/analyze/email`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ raw_email: inputData }),
                        signal: abortRef.current.signal,
                    });

                    if (!res.ok) throw await refusal(res);
                    data = await res.json();

                } else if (type === SCAN_TYPES.DOMAIN || type === SCAN_TYPES.URL) {
                    // ── OSINT-only scan ─────────────────────────
                    const res = await fetch(`${API_BASE}/osint`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ url: inputData }),
                        signal: abortRef.current.signal,
                    });

                    if (!res.ok) throw await refusal(res);
                    data = await res.json();

                } else {
                    // ── Full scan: LLM + OSINT ──────────────────
                    const res = await fetch(`${API_BASE}/fullscan`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ text: inputData, run_osint: runOsint }),
                        signal: abortRef.current.signal,
                    });

                    if (!res.ok) {
                        // Fallback to /analyze only
                        const fallback = await fetch(`${API_BASE}/analyze`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ text: inputData }),
                            signal: abortRef.current.signal,
                        });
                        if (!fallback.ok) throw await refusal(fallback);
                        data = await fallback.json();
                    } else {
                        data = await res.json();
                    }
                }

                // ── Success ─────────────────────────────────────

                const verdict = data?.master_verdict ?? data?.overall_verdict ?? data?.verdict ?? data?.llm_analysis?.verdict ?? "UNKNOWN";
                const confidence = data?.summary?.confidence
                    ?? data?.llm_analysis?.summary?.confidence
                    ?? data?.ai_analysis?.confidence
                    ?? data?.llm_analysis?.ai_analysis?.confidence
                    ?? data?.confidence
                    ?? 0;

                addLog(`Answered after ${((Date.now() - sentAt) / 1000).toFixed(1)} s. Verdict: ${verdict}`, "success");
                noteScan(data);

                setResult(data);
                setState(ANALYSIS_STATE.SUCCESS);

                // Save to history
                addScan({
                    input: typeof inputData === "string" ? inputData.slice(0, 120) : inputData?.name,
                    scanType: type,
                    verdict,
                    confidence,
                    riskScore: data?.risk_score ?? data?.summary?.risk_score ?? 0,
                });

                // Instant real-time signal for the notification bell — fires
                // the moment a critical/dangerous verdict actually happens,
                // instead of TopBar having to poll localStorage to discover
                // it happened. TopBar (or anything else) can listen for this.
                const v = verdict.toUpperCase();
                if (v === "CRITICAL" || v === "DANGEROUS") {
                    window.dispatchEvent(new CustomEvent("sentinel:threat-detected", {
                        detail: {
                            verdict: v,
                            scanType: type,
                            timestamp: new Date().toISOString(),
                        },
                    }));
                }

            } catch (err) {
                if (err.name === "AbortError") return; // cancelled — silent

                // Browsers word a lost connection differently; say it once, plainly.
                const msg = err instanceof TypeError ? "The Sentinel server could not be reached" : err.message ?? "The check failed";
                addLog(msg, "error");
                setError(msg);
                setState(ANALYSIS_STATE.ERROR);

                // Instant real-time signal for a genuine scan failure —
                // distinct from a threat being found: this means the scan
                // itself couldn't complete (backend down, network error,
                // bad response), which the user should know about too.
                window.dispatchEvent(new CustomEvent("sentinel:scan-error", {
                    detail: { message: msg, scanType: type, timestamp: new Date().toISOString() },
                }));
            }
        },
        [addLog, addScan]
    );

    // ── Cancel in-flight scan ───────────────────────────────────
    const cancelScan = useCallback(() => {
        if (abortRef.current) abortRef.current.abort();
        setState(ANALYSIS_STATE.IDLE);
        addLog("Scan cancelled by user.", "warn");
    }, [addLog]);

    // ── Reset everything ────────────────────────────────────────
    const reset = useCallback(() => {
        if (abortRef.current) abortRef.current.abort();
        setState(ANALYSIS_STATE.IDLE);
        setResult(null);
        setError(null);
        setLogs([]);
        setInput("");
    }, []);

    return {
        // Core
        analyze,
        result,
        state,
        isLoading: state === ANALYSIS_STATE.LOADING,
        isSuccess: state === ANALYSIS_STATE.SUCCESS,
        isError: state === ANALYSIS_STATE.ERROR,
        isIdle: state === ANALYSIS_STATE.IDLE,
        error,

        // What has happened so far, and when the scan was sent
        logs,
        startedAt,

        // Scan meta
        scanType,
        setScanType,
        input,

        // Controls
        reset,
        cancelScan,
        addLog,
    };
}

export default useAnalysis;