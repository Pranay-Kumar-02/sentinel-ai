// One job with an answer: start it, wait, get the answer or say why not.

import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_URL } from "../utils/api";

const IDLE = { data: null, error: null, startedAt: null };

function reason(body, status) {
    const detail = Array.isArray(body?.detail) ? body.detail[0]?.msg : body?.detail;
    return typeof detail === "string" ? detail : `The server answered with error ${status}`;
}

/** Ask the Sentinel server. Throws with words that can be shown. */
export async function ask(path, options) {
    let res;
    try {
        res = await fetch(`${BASE_URL}${path}`, options);
    } catch (err) {
        if (err?.name === "AbortError") throw err;
        throw new Error("The Sentinel server could not be reached", { cause: err });
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(reason(body, res.status));
    if (!body) throw new Error("The server’s answer could not be read");
    return body;
}

export const postJson = (body) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** `run(job)` calls job(signal) and keeps its answer. A newer job or `reset` drops an older one. */
export function useTask() {
    const [state, setState] = useState(IDLE);
    const abort = useRef(null);
    useEffect(() => () => abort.current?.abort(), []);

    /** Resolves to the answer, or null when it failed or was cancelled. */
    const run = useCallback(async (job) => {
        abort.current?.abort();
        const control = new AbortController();
        abort.current = control;
        setState({ ...IDLE, startedAt: Date.now() });
        try {
            const data = await job(control.signal);
            if (control.signal.aborted) return null;
            setState({ ...IDLE, data });
            return data;
        } catch (err) {
            if (control.signal.aborted) return null;
            setState({ ...IDLE, error: (err?.message || "Something went wrong").replace(/\.$/, "") });
            return null;
        }
    }, []);

    /** Back to the start, with a message when the input itself was wrong. */
    const reset = useCallback((error = null) => {
        abort.current?.abort();
        setState({ ...IDLE, error: typeof error === "string" ? error.replace(/\.$/, "") : null });
    }, []);
    return { ...state, loading: state.startedAt !== null, run, reset };
}

/** One lookup against the Sentinel server. */
export function useLookup() {
    const { run: start, ...task } = useTask();
    const run = useCallback((path, options) => start((signal) => ask(path, { ...options, signal })), [start]);
    return { ...task, run };
}
