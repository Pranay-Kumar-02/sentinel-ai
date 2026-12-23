// One lookup against the Sentinel server: ask, wait, answer or say why not.

import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_URL } from "../utils/api";

const IDLE = { data: null, error: null, startedAt: null };

export function useLookup() {
    const [state, setState] = useState(IDLE);
    const abort = useRef(null);
    useEffect(() => () => abort.current?.abort(), []);

    /** Resolves to the answer, or null when it failed or was cancelled. */
    const run = useCallback(async (path) => {
        abort.current?.abort();
        const control = new AbortController();
        abort.current = control;
        setState({ ...IDLE, startedAt: Date.now() });
        try {
            const res = await fetch(`${BASE_URL}${path}`, { signal: control.signal });
            const body = await res.json().catch(() => null);
            if (!res.ok) throw new Error(typeof body?.detail === "string" ? body.detail.replace(/\.$/, "") : `The server answered with error ${res.status}`);
            if (!body) throw new Error("The server’s answer could not be read");
            if (control.signal.aborted) return null;
            setState({ data: body, error: null, startedAt: null });
            return body;
        } catch (err) {
            if (control.signal.aborted) return null;
            setState({ ...IDLE, error: err instanceof TypeError ? "The Sentinel server could not be reached" : err.message });
            return null;
        }
    }, []);

    const reset = useCallback(() => { abort.current?.abort(); setState(IDLE); }, []);
    return { ...state, loading: state.startedAt !== null, run, reset };
}
