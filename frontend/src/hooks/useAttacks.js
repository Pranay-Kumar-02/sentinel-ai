// The live attacks, asked for only while somebody can see them.

import { useEffect, useRef, useState } from "react";
import api from "../utils/api";
import { AttackPlayer } from "../utils/attacks";

// The browser's own words for a missing connection ("Failed to fetch") help nobody.
const told = (e) => (!e?.message || e instanceof TypeError ? "The server did not answer." : e.message);
const EVERY = 10_000, RETRY = 20_000, DAY = 5 * 60_000;

/** { player, state: "loading" | "live" | "failed", error, source }. The player fills by itself. */
export function useAttacks(watching) {
    const [player] = useState(() => new AttackPlayer());
    const [status, setStatus] = useState({ state: "loading", error: null, source: null });
    const since = useRef(0);
    useEffect(() => {
        if (!watching) return undefined;
        const stop = new AbortController();
        let timer;
        const ask = async () => {
            if (document.hidden) { timer = setTimeout(ask, 1000); return; }
            let wait = EVERY;
            try {
                // After a long pause it starts afresh; the minutes between are history.
                if (since.current && Date.now() / 1000 + player.ahead - since.current > 60) { since.current = 0; player.clear(); }
                const answer = await api.attacksLive(since.current, stop.signal);
                if (stop.signal.aborted) return;
                player.add(answer, Date.now() / 1000);
                since.current = answer.now;
                setStatus({ state: answer.error ? "failed" : "live", error: answer.error, source: answer.source });
            } catch (e) {
                if (stop.signal.aborted) return;
                wait = RETRY;
                setStatus((s) => ({ ...s, state: "failed", error: told(e) }));
            }
            timer = setTimeout(ask, wait);
        };
        ask();
        return () => { stop.abort(); clearTimeout(timer); };
    }, [watching, player]);
    return { player, ...status };
}

/** The counts of the last 24 hours: { day, error }. */
export function useAttackDay() {
    const [state, setState] = useState({ day: null, error: null });
    useEffect(() => {
        const stop = new AbortController();
        const ask = () => {
            if (document.hidden) return;
            api.attacksDay(stop.signal).then((day) => { if (!stop.signal.aborted) setState({ day, error: null }); }, (e) => { if (!stop.signal.aborted) setState((s) => ({ ...s, error: told(e) })); });
        };
        ask();
        const timer = setInterval(ask, DAY);
        return () => { stop.abort(); clearInterval(timer); };
    }, []);
    return state;
}
